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
import { calendarEventFields, mailMessage } from "./schema";
import { base64UrlToBytes, decryptSecret, encryptSecret, randomToken, sha256 } from "./lib/crypto";
import { siteUrl } from "./lib/env";
import { toEventRecord, type GoogleEvent } from "./lib/google/calendar";
import {
  GOOGLE_SCOPES,
  GoogleError,
  googleFetch,
  requestToken,
  type GoogleConfig,
} from "./lib/google/client";
import {
  buildMessage,
  findAttachment,
  toMailRecord,
  type GmailMessage,
  type GmailThread,
  type MailRecord,
} from "./lib/google/gmail";
import {
  accessTokenFor,
  googleMessage,
  openSession,
  readConfig,
  requireConfig,
} from "./lib/google/session";
import { limiter } from "./lib/limits";
import { DAY } from "./lib/time";

const STATE_TTL_MS = 10 * 60 * 1000;
const SYNC_LOCK_MS = 5 * 60 * 1000;
const MAX_THREADS = 40;
const FETCH_CONCURRENCY = 5;
const CALENDAR_DAYS_BACK = 7;
const CALENDAR_DAYS_AHEAD = 60;
const CALENDAR_PAGES = 4;
/** Larger files are opened in Gmail; an action can only hold so much in memory. */
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

const redirectUri = () => `${siteUrl()}/connect/google`;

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
      available: readConfig() !== null,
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
        await ctx.scheduler.runAfter(0, internal.google.purge, {
          userId: args.userId,
          before: Date.now(),
        });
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
      console.error("Google connect failed:", googleMessage(error));
      throw new ConvexError("Google didn't complete the connection. Please try again.");
    }
    await ctx.scheduler.runAfter(0, internal.google.sync, { userId });
    return null;
  },
});

// ---------------------------------------------------------------- disconnect

/**
 * Removes everything that came from Google, in batches a transaction can hold.
 * Only what was stored before the cutoff goes, so the first sync of a newly
 * connected mailbox is never swept away with the old one.
 */
export const purge = internalMutation({
  args: { userId: v.id("users"), before: v.number() },
  handler: async (ctx, { userId, before }) => {
    const mail = await ctx.db
      .query("mailThreads")
      .withIndex("by_user_created", (q) => q.eq("userId", userId).lt("_creationTime", before))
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
      .withIndex("by_source", (q) =>
        q.eq("userId", userId).eq("source", "google").lt("_creationTime", before),
      )
      .take(100);
    for (const event of events) await ctx.db.delete(event._id);
    // Emails written from scratch belong to the mailbox they were written for.
    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_user_thread", (q) =>
        q.eq("userId", userId).eq("mailThreadId", undefined).lt("_creationTime", before),
      )
      .take(50);
    for (const draft of drafts) await ctx.db.delete(draft._id);
    if (mail.length === 25 || events.length === 100 || drafts.length === 50) {
      await ctx.scheduler.runAfter(0, internal.google.purge, { userId, before });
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
    await ctx.scheduler.runAfter(0, internal.google.purge, { userId, before: Date.now() });
  },
});

/** Tells Google to end the access. Best effort: the local copy goes either way. */
export const revokeAccess = internalAction({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const connection: Doc<"connections"> | null = await ctx.runQuery(
      internal.google.connectionFor,
      { userId },
    );
    const google = readConfig();
    if (!connection || !google) return null;
    try {
      const token = await decryptSecret(connection.refreshToken, google.encryptionKey, userId);
      await fetch(google.endpoints.revoke, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.warn("Could not revoke Google access:", googleMessage(error));
    }
    return null;
  },
});

export const disconnect = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    await ctx.runAction(internal.google.revokeAccess, { userId });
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
  messages: v.array(mailMessage),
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
      if (existing) {
        // "Nothing to do" holds until someone writes again.
        const handled = (existing.handledAt ?? 0) >= record.receivedAt;
        await ctx.db.replace(existing._id, {
          userId,
          ...record,
          ...(handled ? { handledAt: existing.handledAt, needsAttention: false } : {}),
        });
      } else {
        await ctx.db.insert("mailThreads", { userId, ...record });
      }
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
    events: v.array(v.object(calendarEventFields)),
    /** The span Google was asked about. Events outside it are left alone. */
    from: v.number(),
    to: v.number(),
    /** An event added in Orbit while the sync ran is newer than its list. */
    listedAt: v.number(),
  },
  handler: async (ctx, { connectionId, events, from, to, listedAt }) => {
    const connection = await ctx.db.get(connectionId);
    if (!connection) return;
    const { userId } = connection;
    const existing = await ctx.db
      .query("calendarEvents")
      .withIndex("by_source", (q) => q.eq("userId", userId).eq("source", "google"))
      .collect();
    const byId = new Map(existing.map((doc) => [doc.externalId!, doc]));
    for (const event of events) {
      const doc = byId.get(event.externalId);
      const value = { userId, source: "google" as const, ...event };
      if (doc) await ctx.db.replace(doc._id, value);
      else await ctx.db.insert("calendarEvents", value);
      byId.delete(event.externalId);
    }
    for (const doc of byId.values()) {
      const listed = doc.end > from && doc.start < to && doc._creationTime < listedAt;
      if (listed) await ctx.db.delete(doc._id);
    }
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
  const from = now - CALENDAR_DAYS_BACK * DAY;
  const to = now + CALENDAR_DAYS_AHEAD * DAY;
  const items: GoogleEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < CALENDAR_PAGES; page += 1) {
    const result: { items?: GoogleEvent[]; nextPageToken?: string } = await googleFetch(
      token,
      `${google.endpoints.calendar}/calendars/primary/events?${new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        timeMin: new Date(from).toISOString(),
        timeMax: new Date(to).toISOString(),
        maxResults: "250",
        ...(pageToken ? { pageToken } : {}),
      })}`,
    );
    items.push(...(result.items ?? []));
    pageToken = result.nextPageToken;
    if (!pageToken) break;
  }
  const events = items.flatMap((item) => toEventRecord(item, timeZone) ?? []);
  await ctx.runMutation(internal.google.saveEvents, {
    connectionId: connection._id,
    events,
    from,
    // With pages left over, Google only told us about events up to the last one.
    to: pageToken ? (events.at(-1)?.start ?? from) : to,
    listedAt: now,
  });
}

export const sync = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const google = readConfig();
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
      failure = googleMessage(error);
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
    if (!readConfig()) return;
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
    const thread = draft.mailThreadId
      ? owned(await ctx.db.get(draft.mailThreadId), userId, "Email thread")
      : null;
    const limit = await limiter.limit(ctx, "emailsPerDay", { key: userId });
    if (!limit.ok) {
      throw new ConvexError("You've sent a lot of email today. Try again tomorrow.");
    }
    await ctx.db.patch(draft._id, { status: "sending", sendingAt: Date.now() });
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
    await ctx.db.patch(draftId, {
      status: outcome,
      sendingAt: undefined,
      ...(outcome === "sent" ? { sentAt: now } : {}),
    });
    const thread = draft.mailThreadId ? await ctx.db.get(draft.mailThreadId) : null;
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
    // Opened first: a failure here is safely before anything has been sent.
    const { google, connection, token } = await openSession(ctx, userId);
    const { name }: { name: string } = await ctx.runQuery(internal.users.profile, { userId });
    const { draft, thread }: { draft: Doc<"drafts">; thread: Doc<"mailThreads"> | null } =
      await ctx.runMutation(internal.google.claimDraft, { userId, draftId, approvedAt });

    const settle = (outcome: "sent" | "draft" | "uncertain") =>
      ctx.runMutation(internal.google.settleDraft, {
        draftId: draft._id,
        outcome,
        senderName: name,
      });

    let raw: string;
    try {
      raw = buildMessage({
        from: connection.email,
        // A reply has exactly one recipient, whatever its address looks like.
        to: thread ? [draft.to] : draft.to.split(", "),
        subject: draft.subject,
        body: draft.body,
        messageId: `<orbit-${draft._id}@${connection.email.split("@")[1]}>`,
        inReplyTo: thread?.lastMessageId,
        references: thread?.references,
      });
    } catch (error) {
      await settle("draft");
      throw new ConvexError(googleMessage(error));
    }

    try {
      await googleFetch(token, `${google.endpoints.gmail}/messages/send`, {
        method: "POST",
        body: { raw, ...(thread ? { threadId: thread.externalId } : {}) },
      });
    } catch (error) {
      // A 4xx is a definite "no". A timeout or 5xx might have been delivered.
      const refused =
        error instanceof GoogleError && error.status >= 400 && error.status < 500;
      await settle(refused ? "draft" : "uncertain");
      throw new ConvexError(
        refused
          ? googleMessage(error)
          : "Gmail didn't confirm the send. Check your Sent folder before trying again.",
      );
    }
    await settle("sent");
    return { draftId: draft._id, to: draft.to, subject: draft.subject, sentAt: Date.now() };
  },
});

/**
 * Sends a draft from the inbox. Pressing Send is the approval, for the version
 * that was on screen: a draft that changed since then is refused.
 */
export const sendFromInbox = action({
  args: { draftId: v.id("drafts"), seenAt: v.number() },
  returns: v.null(),
  handler: async (ctx, { draftId, seenAt }) => {
    const userId = await requireUserId(ctx);
    await ctx.runMutation(internal.inbox.authorizeSend, { userId, draftId });
    await ctx.runAction(internal.google.sendDraft, { userId, draftId, approvedAt: seenAt });
    return null;
  },
});

// ---------------------------------------------------------------- attachments

/** The stored thread, only if it is this person's and holds that message. */
export const attachmentOwner = internalQuery({
  args: { userId: v.id("users"), threadId: v.id("mailThreads"), messageId: v.string() },
  handler: async (ctx, { userId, threadId, messageId }) => {
    const thread = owned(await ctx.db.get(threadId), userId, "Email");
    if (!thread.messages.some((message) => message.id === messageId)) {
      throw new ConvexError("Attachment not found.");
    }
    return null;
  },
});

/** Read from Gmail when asked for. Orbit never stores the files. */
export const downloadAttachment = action({
  args: { threadId: v.id("mailThreads"), messageId: v.string(), partId: v.string() },
  returns: v.object({ name: v.string(), data: v.bytes() }),
  handler: async (ctx, { threadId, messageId, partId }) => {
    const userId = await requireUserId(ctx);
    await ctx.runQuery(internal.google.attachmentOwner, { userId, threadId, messageId });
    const { google, token } = await openSession(ctx, userId);
    const base = `${google.endpoints.gmail}/messages/${encodeURIComponent(messageId)}`;
    try {
      // Gmail's attachment ids change between reads, so look this one up again.
      const message = await googleFetch<GmailMessage>(token, `${base}?format=full`);
      const file = findAttachment(message, partId);
      if (!file) throw new ConvexError("This attachment is no longer in Gmail.");
      if (file.size > MAX_ATTACHMENT_BYTES) {
        throw new ConvexError("This file is too large to open here. Open the email in Gmail.");
      }
      const content = file.attachmentId
        ? (
            await googleFetch<{ data: string }>(
              token,
              `${base}/attachments/${encodeURIComponent(file.attachmentId)}`,
            )
          ).data
        : (file.data ?? "");
      return { name: file.name, data: base64UrlToBytes(content).buffer };
    } catch (error) {
      if (error instanceof ConvexError) throw error;
      throw new ConvexError(googleMessage(error));
    }
  },
});
