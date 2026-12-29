import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";
import { randomToken } from "./lib/crypto";
import { STALE_RUN_MS } from "./lib/runGuard";

/** Everything Orbit stores about a person, by table. */
const EXPORTED = [
  "threads",
  "agentRuns",
  "executions",
  "approvals",
  "auditEvents",
  "mailThreads",
  "drafts",
  "calendarEvents",
  "tasks",
] as const;

type Table = (typeof EXPORTED)[number] | "connections";

/** Every one of these tables has an index that starts with the user. */
function mine(ctx: QueryCtx, table: Table, userId: Id<"users">) {
  const index = ["approvals", "drafts", "tasks"].includes(table) ? "by_user_status" : "by_user";
  // The tables differ only in their other fields, which nothing here looks at.
  return ctx.db
    .query(table as "threads")
    .withIndex(index as "by_user", (q) => q.eq("userId", userId));
}

/**
 * One page of the person's own data. The browser asks for page after page and
 * builds the file, so an account of any size can be downloaded.
 */
export const exportPage = query({
  args: {
    table: v.union(...EXPORTED.map((table) => v.literal(table))),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { table, paginationOpts }) => {
    const userId = await requireUserId(ctx);
    const page = await mine(ctx, table, userId).paginate({
      ...paginationOpts,
      numItems: Math.min(paginationOpts.numItems, 20),
    });
    const rows = page.page.map(({ userId: _owner, ...row }) => row);
    return { rows, isDone: page.isDone, cursor: page.continueCursor };
  },
});

/** The messages of one conversation, page by page. */
export const exportMessages = query({
  args: { threadId: v.id("threads"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { threadId, paginationOpts }) => {
    owned(await ctx.db.get(threadId), await requireUserId(ctx), "Conversation");
    const page = await ctx.db
      .query("messages")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 200) });
    return { rows: page.page, isDone: page.isDone, cursor: page.continueCursor };
  },
});

export const exportProfile = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    const connection = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const email: string | null = await ctx.runQuery(
      components.authEmail.verifiedEmails.getPrimaryEmail,
      { userId },
    );
    return {
      email,
      name: user?.name ?? null,
      timeZone: user?.timeZone ?? null,
      createdAt: user?._creationTime ?? null,
      // Never the tokens: the file would become a key to the mailbox.
      google: connection
        ? { email: connection.email, connectedAt: connection.connectedAt }
        : null,
    };
  },
});

/** Checks the password, then ends the account for good in one transaction. */
export const close = internalMutation({
  args: { userId: v.id("users"), password: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { userId, password }): Promise<string | null> => {
    const check = await ctx.runMutation(components.authPassword.public.verifyPassword, {
      userId,
      password,
    });
    if (!check.success) {
      return check.userError.error === "RATE_LIMITED"
        ? "Too many tries. Wait a few minutes and try again."
        : "That password isn't right.";
    }
    await ctx.db.patch(userId, { deletedAt: Date.now(), name: undefined, timeZone: undefined });
    const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map((session) => session.sessionId),
    });
    await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, { userId });
    // The library can't remove a password hash, so it is replaced by one of nothing anyone knows.
    await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
      userId,
      password: randomToken(48),
      minimumLength: 10,
    });
    await ctx.scheduler.runAfter(0, internal.account.finishDeletion, { userId });
    // A request that was still running could write a last row. Actions are over
    // well before this second pass, which also removes the account itself. It is
    // scheduled here so that it happens even if the first pass is cut off.
    await ctx.scheduler.runAfter(STALE_RUN_MS, internal.account.wipe, { userId, last: true });
    return null;
  },
});

/** Null when the account is gone, otherwise what to tell the person. */
export const deleteAccount = action({
  args: { password: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { password }): Promise<string | null> => {
    const userId = await requireUserId(ctx);
    return ctx.runMutation(internal.account.close, { userId, password });
  },
});

/** Hands Google's access back, then removes the stored data. */
export const finishDeletion = internalAction({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await ctx.runAction(internal.google.revokeAccess, { userId });
    await ctx.runMutation(internal.account.wipe, { userId, last: false });
    return null;
  },
});

/** Messages belong to a conversation, and a conversation goes once it is empty. */
async function wipeConversations(ctx: MutationCtx, userId: Id<"users">): Promise<boolean> {
  const thread = await mine(ctx, "threads", userId).first();
  if (!thread) return true;
  const messages = await ctx.db
    .query("messages")
    .withIndex("by_thread", (q) => q.eq("threadId", thread._id))
    .take(200);
  for (const message of messages) await ctx.db.delete(message._id);
  if (messages.length < 200) await ctx.db.delete(thread._id);
  return false;
}

/** Deletes in batches that fit a transaction, and carries on until nothing is left. */
export const wipe = internalMutation({
  args: { userId: v.id("users"), last: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, last }) => {
    let done = await wipeConversations(ctx, userId);
    if (done) {
      for (const table of [...EXPORTED, "connections"] as const) {
        const limit = table === "mailThreads" || table === "executions" ? 20 : 100;
        const rows = await mine(ctx, table, userId).take(limit);
        for (const row of rows) await ctx.db.delete(row._id);
        if (rows.length === limit) {
          done = false;
          break;
        }
      }
    }
    if (!done) {
      await ctx.scheduler.runAfter(0, internal.account.wipe, { userId, last });
    } else if (last && (await ctx.db.get(userId))) {
      await ctx.db.delete(userId);
    }
    return null;
  },
});
