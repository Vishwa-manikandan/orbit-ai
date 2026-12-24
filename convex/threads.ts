import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";

/**
 * Conversations for one user. Search matches the title and every message in
 * the thread, so a phrase from deep in a conversation still finds it; archived
 * threads are excluded unless the caller asks for them.
 */
export const list = query({
  args: {
    query: v.optional(v.string()),
    archived: v.optional(v.boolean()),
  },
  handler: async (ctx, { query: search, archived }) => {
    const userId = await requireUserId(ctx);
    const threads = await ctx.db
      .query("threads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(80);

    const needle = search?.trim().toLowerCase();
    const wantArchived = Boolean(archived);
    const result = [];

    for (const thread of threads) {
      const isArchived = Boolean(thread.archivedAt);
      if (isArchived !== wantArchived) continue;

      const messages = await ctx.db
        .query("messages")
        .withIndex("by_thread", (q) => q.eq("threadId", thread._id))
        .order("desc")
        .take(40);

      if (needle) {
        const haystack = [thread.title, ...messages.map((message) => message.content)]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) continue;
      }

      const last = messages[0];
      const titleMatch =
        needle && thread.title.toLowerCase().includes(needle) ? thread.title : undefined;
      result.push({
        id: thread._id,
        title: thread.title,
        updatedAt: thread.updatedAt,
        createdAt: thread.createdAt,
        archived: isArchived,
        archivedAt: thread.archivedAt ?? null,
        preview:
          last?.content.replace(/\s+/g, " ").replace(/[*_`#]/g, "").slice(0, 120) ||
          "No messages yet",
        match: needle ? (titleMatch ?? null) : null,
      });

      if (result.length >= 40) break;
    }

    return result;
  },
});

export const archivedCount = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const threads = await ctx.db
      .query("threads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(80);
    return threads.filter((thread) => Boolean(thread.archivedAt)).length;
  },
});

export const create = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const now = Date.now();
    return await ctx.db.insert("threads", {
      title: "New conversation",
      userId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** The conversation to open first: the latest one, or a new empty one. */
export const openLatest = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const recent = await ctx.db
      .query("threads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(20);
    const current = recent.find((thread) => !thread.archivedAt);
    if (current) return current._id;
    const now = Date.now();
    return await ctx.db.insert("threads", {
      title: "New conversation",
      userId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const rename = mutation({
  args: { threadId: v.id("threads"), title: v.string() },
  handler: async (ctx, { threadId, title }) => {
    owned(await ctx.db.get(threadId), await requireUserId(ctx), "Conversation");

    const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!clean) throw new ConvexError("A conversation needs a title.");
    await ctx.db.patch(threadId, { title: clean, updatedAt: Date.now() });
    return clean;
  },
});

export const archive = mutation({
  args: { threadId: v.id("threads"), archived: v.boolean() },
  handler: async (ctx, { threadId, archived }) => {
    const userId = await requireUserId(ctx);
    const thread = owned(await ctx.db.get(threadId), userId, "Conversation");

    await ctx.db.patch(threadId, {
      archivedAt: archived ? Date.now() : undefined,
      updatedAt: thread.updatedAt,
    });
    return { archived };
  },
});

/**
 * Deletes the conversation and everything derived from it. Audit events are
 * intentionally left in place: they are the append-only record of what the
 * agent did, not part of the conversation.
 */
export const remove = mutation({
  args: { threadId: v.id("threads") },
  handler: async (ctx, { threadId }) => {
    owned(await ctx.db.get(threadId), await requireUserId(ctx), "Conversation");

    const runs = await ctx.db
      .query("agentRuns")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .collect();

    for (const run of runs) {
      const executions = await ctx.db
        .query("executions")
        .withIndex("by_run", (q) => q.eq("runId", run._id))
        .collect();
      for (const execution of executions) await ctx.db.delete(execution._id);

      const approvals = await ctx.db
        .query("approvals")
        .withIndex("by_run", (q) => q.eq("runId", run._id))
        .collect();
      for (const approval of approvals) await ctx.db.delete(approval._id);

      await ctx.db.delete(run._id);
    }

    const messages = await ctx.db
      .query("messages")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .collect();
    for (const message of messages) await ctx.db.delete(message._id);

    await ctx.db.delete(threadId);
    return { deleted: true };
  },
});
