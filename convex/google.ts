import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  query,
  type ActionCtx,
} from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";
import { decryptSecret, encryptSecret, randomToken, sha256 } from "./lib/crypto";
import { siteUrl } from "./lib/env";
import { toEventRecord, type GoogleEvent } from "./lib/google/calendar";
import {
  GOOGLE_SCOPES,
  GoogleError,
  googleConfig,
  googleFetch,
  requestToken,
  type GoogleConfig,
} from "./lib/google/client";
import { buildReply, toMailRecord, type GmailThread, type MailRecord } from "./lib/google/gmail";
import { DAY } from "./lib/time";

const STATE_TTL_MS = 10 * 60 * 1000;
const SYNC_LOCK_MS = 5 * 60 * 1000;
const MAX_THREADS = 40;
const FETCH_CONCURRENCY = 5;

function config(): GoogleConfig | null {
  return googleConfig(process.env as Record<string, string | undefined>);
}

function requireConfig(): GoogleConfig {
  const value = config();
  if (!value) throw new ConvexError("Google isn't set up on this Orbit server yet.");
  return value;
}

const redirectUri = () => `${siteUrl()}/connect/google`;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Google sync failed.";
}

// ---------------------------------------------------------------- status

export const status = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const connection = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    return {
      /** False when the person running this server has not added Google keys. */
      available: config() !== null,
      connection: connection
        ? {
            email: connection.email,
            status: connection.status,
            syncing: Boolean(connection.syncStartedAt),
            lastSyncedAt: connection.lastSyncedAt ?? null,
            lastError: connection.lastError ?? null,
          }
        : null,
    };
  },
});

export const connectionFor = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) =>
    ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first(),
});

// ---------------------------------------------------------------- connect

export const saveState = internalMutation({
  args: { userId: v.id("users"), stateHash: v.string(), codeVerifier: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("oauthStates")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .take(50);
    for (const row of expired) await ctx.db.delete(row._id);
    await ctx.db.insert("oauthStates", { ...args, expiresAt: now + STATE_TTL_MS });
  },
});

/** Single use: the row is removed in the same transaction that returns it. */
export const consumeState = internalMutation({
  args: { userId: v.id("users"), stateHash: v.string() },
  handler: async (ctx, { userId, stateHash }) => {
    const row = await ctx.db
      .query("oauthStates")
      .withIndex("by_hash", (q) => q.eq("stateHash", stateHash))
      .first();
    // Someone else's state is left alone; it is simply not valid here.
    if (!row || row.userId !== userId) return null;
    await ctx.db.delete(row._id);
    return row.expiresAt > Date.now() ? { codeVerifier: row.codeVerifier } : null;
  },
});

export const beginConnect = action({
  args: {},
  returns: v.string(),
  handler: async (ctx): Promise<string> => {
    const userId = await requireUserId(ctx);
    const google = requireConfig();
    const state = randomToken();
    const codeVerifier = randomToken(48);
    await ctx.runMutation(internal.google.saveState, {
      userId,
      stateHash: await sha256(state),
      codeVerifier,
    });
    const url = new URL(google.endpoints.auth);
    url.search = new URLSearchParams({
      client_id: google.clientId,
      redirect_uri: redirectUri(),
      response_type: "code",
      scope: GOOGLE_SCOPES.join(" "),
      state,
      code_challenge: await sha256(codeVerifier),
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
    }).toString();
    return url.toString();
  },
});

export const saveConnection = internalMutation({
  args: {
    userId: v.id("users"),
    email: v.string(),
    refreshToken: v.string(),
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (existing) {
      // A different mailbox must not inherit the previous one's mail.
      if (existing.email !== args.email) {
        await ctx.scheduler.runAfter(0, internal.google.purge, { userId: args.userId });
      }
      await ctx.db.delete(existing._id);
    }
    await ctx.db.insert("connections", { ...args, status: "active", connectedAt: Date.now() });
    await ctx.db.insert("auditEvents", {
      userId: args.userId,
      actor: "user",
      action: "integration.connected",
      subject: "Google account",
      detail: "Gmail and Google Calendar connected.",
      createdAt: Date.now(),
    });
  },
});

export const finishConnect = action({
  args: { code: v.string(), state: v.string() },
  returns: v.null(),
  handler: async (ctx, { code, state }) => {
    const userId = await requireUserId(ctx);
    const google = requireConfig();
    const saved: { codeVerifier: string } | null = await ctx.runMutation(
      internal.google.consumeState,
      { userId, stateHash: await sha256(state) },
    );
    if (!saved) throw new ConvexError("This Google sign-in expired. Start it again.");

    try {
      const tokens = await requestToken(google, {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(),
        code_verifier: saved.codeVerifier,
      });
      // Google lets people untick permissions; without these nothing works.
      const granted = (tokens.scope ?? "").split(" ");
      const missing = GOOGLE_SCOPES.filter(
        (scope) => scope.startsWith("https://") && !granted.includes(scope),
      );
      if (missing.length > 0 || !tokens.refresh_token) {
        throw new ConvexError(
          "Orbit needs every permission on the Google screen. Connect again and leave them all ticked.",
        );
      }
      const profile = await googleFetch<{ emailAddress: string }>(
        tokens.access_token,
        `${google.endpoints.gmail}/profile`,
      );
      await ctx.runMutation(internal.google.saveConnection, {
        userId,
        email: profile.emailAddress.toLowerCase(),
        refreshToken: await encryptSecret(tokens.refresh_token, google.encryptionKey, userId),
        accessToken: await encryptSecret(tokens.access_token, google.encryptionKey, userId),
        accessTokenExpiresAt: Date.now() + tokens.expires_in * 1000,
      });
    } catch (error) {
      if (error instanceof ConvexError) throw error;
      console.error("Google connect failed:", messageOf(error));
      throw new ConvexError("Google didn't complete the connection. Please try again.");
    }
    await ctx.scheduler.runAfter(0, internal.google.sync, { userId });
    return null;
  },
});

// ---------------------------------------------------------------- disconnect

/** Removes everything that came from Google, in batches a transaction can hold. */
export const purge = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const mail = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(25);
    for (const thread of mail) {
      const drafts = await ctx.db
        .query("drafts")
        .withIndex("by_mail_thread", (q) => q.eq("mailThreadId", thread._id))
        .collect();
      for (const draft of drafts) await ctx.db.delete(draft._id);
      await ctx.db.delete(thread._id);
    }
    const events = await ctx.db
      .query("calendarEvents")
      .withIndex("by_external", (q) => q.eq("userId", userId).gt("externalId", ""))
      .take(100);
    for (const event of events) await ctx.db.delete(event._id);
    if (mail.length === 25 || events.length === 100) {
      await ctx.scheduler.runAfter(0, internal.google.purge, { userId });
    }
  },
});

export const removeConnection = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    await ctx.db.insert("auditEvents", {
      userId,
      actor: "user",
      action: "integration.disconnected",
      subject: "Google account",
      detail: "Access revoked and synced mail and events deleted.",
      createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.google.purge, { userId });
  },
});

export const disconnect = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const connection: Doc<"connections"> | null = await ctx.runQuery(
      internal.google.connectionFor,
      { userId },
    );
    if (!connection) return null;
    const google = config();
    if (google) {
      // Best effort: the local copy goes away even if Google can't be reached.
      try {
        const token = await decryptSecret(connection.refreshToken, google.encryptionKey, userId);
        await fetch(google.endpoints.revoke, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }).toString(),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (error) {
        console.warn("Could not revoke Google access:", messageOf(error));
      }
    }
    await ctx.runMutation(internal.google.removeConnection, { userId });
    return null;
  },
});

// ---------------------------------------------------------------- tokens

export const updateAccessToken = internalMutation({
  args: {
    connectionId: v.id("connections"),
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
  },
  handler: async (ctx, { connectionId, ...patch }) => {
    if (await ctx.db.get(connectionId)) await ctx.db.patch(connectionId, patch);
  },
});

export const markReconnect = internalMutation({
  args: { userId: v.id("users"), error: v.string() },
  handler: async (ctx, { userId, error }) => {
    const connection = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (connection) {
      await ctx.db.patch(connection._id, { status: "needs_reconnect", lastError: error });
    }
  },
});

/** A usable access token, refreshed when it is about to expire. */
async function accessTokenFor(
  ctx: ActionCtx,
  google: GoogleConfig,
  connection: Doc<"connections">,
): Promise<string> {
  if (connection.accessTokenExpiresAt > Date.now() + 60_000) {
    return decryptSecret(connection.accessToken, google.encryptionKey, connection.userId);
  }
  const tokens = await requestToken(google, {
    grant_type: "refresh_token",
    refresh_token: await decryptSecret(
      connection.refreshToken,
      google.encryptionKey,
      connection.userId,
    ),
  });
  await ctx.runMutation(internal.google.updateAccessToken, {
    connectionId: connection._id,
    accessToken: await encryptSecret(tokens.access_token, google.encryptionKey, connection.userId),
    accessTokenExpiresAt: Date.now() + tokens.expires_in * 1000,
  });
  return tokens.access_token;
}

// ---------------------------------------------------------------- sync

export const claimSync = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const connection = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (!connection || connection.status !== "active") return null;
    const now = Date.now();
    if (connection.syncStartedAt && now - connection.syncStartedAt < SYNC_LOCK_MS) return null;
    await ctx.db.patch(connection._id, { syncStartedAt: now });
    return connection;
  },
});

export const finishSync = internalMutation({
  args: { connectionId: v.id("connections"), error: v.optional(v.string()) },
  handler: async (ctx, { connectionId, error }) => {
    if (!(await ctx.db.get(connectionId))) return;
    await ctx.db.patch(connectionId, {
      syncStartedAt: undefined,
      lastError: error,
      ...(error ? {} : { lastSyncedAt: Date.now() }),
    });
  },
});

export const knownThreads = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const docs = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(MAX_THREADS * 2);
    return docs.map((doc) => ({ externalId: doc.externalId, historyId: doc.historyId }));
  },
});

const mailRecord = v.object({
  externalId: v.string(),
  historyId: v.string(),
  from: v.string(),
  fromEmail: v.string(),
  replyTo: v.string(),
  subject: v.string(),
  snippet: v.string(),
  unread: v.boolean(),
  needsAttention: v.boolean(),
  labels: v.array(v.string()),
  receivedAt: v.number(),
  lastMessageId: v.optional(v.string()),
  references: v.optional(v.string()),
  messages: v.array(v.object({ from: v.string(), body: v.string(), sentAt: v.number() })),
});

export const saveMail = internalMutation({
  args: { connectionId: v.id("connections"), records: v.array(mailRecord) },
  handler: async (ctx, { connectionId, records }) => {
    // A disconnect during a sync must win: nothing is written back afterwards.
    const connection = await ctx.db.get(connectionId);
    if (!connection) return;
    const { userId } = connection;
    for (const record of records) {
      const existing = await ctx.db
        .query("mailThreads")
        .withIndex("by_external", (q) =>
          q.eq("userId", userId).eq("externalId", record.externalId),
        )
        .first();
      if (existing) await ctx.db.replace(existing._id, { userId, ...record });
      else await ctx.db.insert("mailThreads", { userId, ...record });
    }
  },
});

/** Drops threads that left the inbox, except ones holding an unsent draft. */
export const pruneMail = internalMutation({
  args: { connectionId: v.id("connections"), keep: v.array(v.string()) },
  handler: async (ctx, { connectionId, keep }) => {
    const connection = await ctx.db.get(connectionId);
    if (!connection) return;
    const kept = new Set(keep);
    const docs = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", connection.userId))
      .order("desc")
      .take(MAX_THREADS * 2);
    for (const doc of docs) {
      if (kept.has(doc.externalId)) continue;
      const drafts = await ctx.db
        .query("drafts")
        .withIndex("by_mail_thread", (q) => q.eq("mailThreadId", doc._id))
        .collect();
      if (drafts.some((draft) => draft.status !== "sent")) {
        await ctx.db.patch(doc._id, { needsAttention: false });
        continue;
      }
      for (const draft of drafts) await ctx.db.delete(draft._id);
      await ctx.db.delete(doc._id);
    }
  },
});

export const saveEvents = internalMutation({
  args: {
    connectionId: v.id("connections"),
    events: v.array(
      v.object({
        externalId: v.string(),
        title: v.string(),
        start: v.number(),
        end: v.number(),
        allDay: v.boolean(),
        location: v.string(),
        attendees: v.array(v.object({ name: v.string(), email: v.string() })),
        description: v.string(),
      }),
    ),
  },
  handler: async (ctx, { connectionId, events }) => {
    const connection = await ctx.db.get(connectionId);
    if (!connection) return;
    const { userId } = connection;
    const existing = await ctx.db
      .query("calendarEvents")
      .withIndex("by_external", (q) => q.eq("userId", userId).gt("externalId", ""))
      .collect();
    const byId = new Map(existing.map((doc) => [doc.externalId!, doc]));
    for (const event of events) {
      const doc = byId.get(event.externalId);
      const value = { userId, source: "google" as const, ...event };
      if (doc) await ctx.db.replace(doc._id, value);
      else await ctx.db.insert("calendarEvents", value);
      byId.delete(event.externalId);
    }
    for (const doc of byId.values()) await ctx.db.delete(doc._id);
  },
});

async function syncMail(
  ctx: ActionCtx,
  google: GoogleConfig,
  token: string,
  connection: Doc<"connections">,
) {
  const base = google.endpoints.gmail;
  const list = await googleFetch<{ threads?: { id: string; historyId?: string }[] }>(
    token,
    `${base}/threads?${new URLSearchParams({
      q: "in:inbox newer_than:30d",
      maxResults: String(MAX_THREADS),
    })}`,
  );
  const threads = list.threads ?? [];
  const known: { externalId: string; historyId: string }[] = await ctx.runQuery(
    internal.google.knownThreads,
    { userId: connection.userId },
  );
  const seen = new Map(known.map((item) => [item.externalId, item.historyId]));
  const changed = threads.filter(
    (thread) => !thread.historyId || seen.get(thread.id) !== thread.historyId,
  );

  for (let index = 0; index < changed.length; index += FETCH_CONCURRENCY) {
    const batch = await Promise.all(
      changed
        .slice(index, index + FETCH_CONCURRENCY)
        .map((thread) => googleFetch<GmailThread>(token, `${base}/threads/${thread.id}?format=full`)),
    );
    const records = batch
      .map((thread) => toMailRecord(thread, connection.email))
      .filter((record): record is MailRecord => record !== null);
    await ctx.runMutation(internal.google.saveMail, { connectionId: connection._id, records });
  }
  await ctx.runMutation(internal.google.pruneMail, {
    connectionId: connection._id,
    keep: threads.map((thread) => thread.id),
  });
}

async function syncCalendar(
  ctx: ActionCtx,
  google: GoogleConfig,
  token: string,
  connection: Doc<"connections">,
) {
  const { timeZone }: { timeZone: string } = await ctx.runQuery(internal.users.profile, {
    userId: connection.userId,
  });
  const now = Date.now();
  const items: GoogleEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 4; page += 1) {
    const result: { items?: GoogleEvent[]; nextPageToken?: string } = await googleFetch(
      token,
      `${google.endpoints.calendar}/calendars/primary/events?${new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        timeMin: new Date(now - DAY).toISOString(),
        timeMax: new Date(now + 30 * DAY).toISOString(),
        maxResults: "250",
        ...(pageToken ? { pageToken } : {}),
      })}`,
    );
    items.push(...(result.items ?? []));
    pageToken = result.nextPageToken;
    if (!pageToken) break;
  }
  await ctx.runMutation(internal.google.saveEvents, {
    connectionId: connection._id,
    events: items.flatMap((item) => toEventRecord(item, timeZone) ?? []),
  });
}

export const sync = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const google = config();
    if (!google) return;
    const connection: Doc<"connections"> | null = await ctx.runMutation(
      internal.google.claimSync,
      { userId },
    );
    if (!connection) return;
    let failure: string | undefined;
    try {
      const token = await accessTokenFor(ctx, google, connection);
      await syncMail(ctx, google, token, connection);
      await syncCalendar(ctx, google, token, connection);
    } catch (error) {
      failure = messageOf(error);
      console.warn("Google sync failed:", failure);
      if (error instanceof GoogleError && error.reconnect) {
        await ctx.runMutation(internal.google.markReconnect, { userId, error: failure });
      }
    }
    await ctx.runMutation(internal.google.finishSync, {
      connectionId: connection._id,
      error: failure,
    });
  },
});

export const syncNow = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    await ctx.runAction(internal.google.sync, { userId });
    return null;
  },
});

export const activeUsers = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query("connections")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .paginate({ cursor, numItems: 100 });
    return {
      userIds: page.page.map((item) => item.userId),
      cursor: page.isDone ? null : page.continueCursor,
    };
  },
});

export const syncAll = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!config()) return;
    let cursor: string | null = null;
    let index = 0;
    do {
      const page: { userIds: Id<"users">[]; cursor: string | null } = await ctx.runQuery(
        internal.google.activeUsers,
        { cursor },
      );
      for (const userId of page.userIds) {
        // Spread the load so many accounts don't hit Google in the same second.
        await ctx.scheduler.runAfter(index * 500, internal.google.sync, { userId });
        index += 1;
      }
      cursor = page.cursor;
    } while (cursor);
  },
});

// ---------------------------------------------------------------- send

/** Claims the draft so two approvals, tabs or retries cannot both send it. */
export const claimDraft = internalMutation({
  args: { userId: v.id("users"), draftId: v.string(), approvedAt: v.number() },
  handler: async (ctx, { userId, draftId, approvedAt }) => {
    const id = ctx.db.normalizeId("drafts", draftId);
    const draft = owned(id ? await ctx.db.get(id) : null, userId, "Draft");
    if (draft.status === "sent") throw new ConvexError("That draft was already sent.");
    if (draft.status !== "draft") {
      throw new ConvexError("That draft is already being sent. Check your Gmail Sent folder.");
    }
    if (draft.updatedAt > approvedAt) {
      throw new ConvexError("The draft changed after you were asked to approve it. Ask again.");
    }
    const thread = owned(await ctx.db.get(draft.mailThreadId), userId, "Email thread");
    await ctx.db.patch(draft._id, { status: "sending" });
    return { draft, thread };
  },
});

export const settleDraft = internalMutation({
  args: {
    draftId: v.id("drafts"),
    outcome: v.union(v.literal("sent"), v.literal("draft"), v.literal("uncertain")),
    senderName: v.string(),
  },
  handler: async (ctx, { draftId, outcome, senderName }) => {
    const draft = await ctx.db.get(draftId);
    if (!draft) return;
    const now = Date.now();
    await ctx.db.patch(draftId, { status: outcome, ...(outcome === "sent" ? { sentAt: now } : {}) });
    const thread = await ctx.db.get(draft.mailThreadId);
    if (outcome === "sent" && thread) {
      await ctx.db.patch(thread._id, {
        needsAttention: false,
        unread: false,
        messages: [
          ...thread.messages,
          { from: senderName || "You", body: draft.body, sentAt: now },
        ].slice(-10),
      });
    }
  },
});

export const sendDraft = internalAction({
  args: { userId: v.id("users"), draftId: v.string(), approvedAt: v.number() },
  handler: async (
    ctx,
    { userId, draftId, approvedAt },
  ): Promise<{ draftId: string; to: string; subject: string; sentAt: number }> => {
    const google = requireConfig();
    const connection: Doc<"connections"> | null = await ctx.runQuery(
      internal.google.connectionFor,
      { userId },
    );
    if (!connection) throw new ConvexError("Connect Google before sending email.");
    // Refresh first: a failure here is safely before anything has been sent.
    const token = await accessTokenFor(ctx, google, connection).catch(async (error: unknown) => {
      if (error instanceof GoogleError && error.reconnect) {
        await ctx.runMutation(internal.google.markReconnect, { userId, error: messageOf(error) });
      }
      throw new ConvexError(messageOf(error));
    });
    const { name }: { name: string } = await ctx.runQuery(internal.users.profile, { userId });
    const { draft, thread }: { draft: Doc<"drafts">; thread: Doc<"mailThreads"> } =
      await ctx.runMutation(internal.google.claimDraft, { userId, draftId, approvedAt });

    const settle = (outcome: "sent" | "draft" | "uncertain") =>
      ctx.runMutation(internal.google.settleDraft, {
        draftId: draft._id,
        outcome,
        senderName: name,
      });

    let raw: string;
    try {
      raw = buildReply({
        from: connection.email,
        to: draft.to,
        subject: draft.subject,
        body: draft.body,
        messageId: `<orbit-${draft._id}@${connection.email.split("@")[1]}>`,
        inReplyTo: thread.lastMessageId,
        references: thread.references,
      });
    } catch (error) {
      await settle("draft");
      throw new ConvexError(messageOf(error));
    }

    try {
      await googleFetch(token, `${google.endpoints.gmail}/messages/send`, {
        method: "POST",
        body: { raw, threadId: thread.externalId },
      });
    } catch (error) {
      // A 4xx is a definite "no". A timeout or 5xx might have been delivered.
      const refused =
        error instanceof GoogleError && error.status >= 400 && error.status < 500;
      await settle(refused ? "draft" : "uncertain");
      throw new ConvexError(
        refused
          ? messageOf(error)
          : "Gmail didn't confirm the send. Check your Sent folder before trying again.",
      );
    }
    await settle("sent");
    return { draftId: draft._id, to: draft.to, subject: draft.subject, sentAt: Date.now() };
  },
});

/**
 * Sends a reply from the inbox. Pressing Send is the approval, for the version
 * that was on screen: a draft that changed since then is refused.
 */
export const sendReply = action({
  args: { draftId: v.id("drafts"), seenAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { draftId, seenAt }) => {
    const userId = await requireUserId(ctx);
    await ctx.runMutation(internal.inbox.authorizeSend, { userId, draftId });
    await ctx.runAction(internal.google.sendDraft, { userId, draftId, approvedAt: seenAt });
    return null;
  },
});
