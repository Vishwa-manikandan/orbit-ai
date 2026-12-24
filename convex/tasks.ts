import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";

const cleanTitle = (title: string) => {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) throw new ConvexError("Give the follow-up a title.");
  if (clean.length > 200) throw new ConvexError("Keep the title under 200 characters.");
  return clean;
};

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const byStatus = (status: "open" | "done", limit: number) =>
      ctx.db
        .query("tasks")
        .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", status))
        .order("desc")
        .take(limit);
    const [open, done] = await Promise.all([byStatus("open", 200), byStatus("done", 50)]);
    return {
      open: open.sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)),
      done: done.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
    };
  },
});

export const create = mutation({
  args: { title: v.string(), dueAt: v.optional(v.number()) },
  handler: async (ctx, { title, dueAt }) => {
    const userId = await requireUserId(ctx);
    return ctx.db.insert("tasks", {
      userId,
      title: cleanTitle(title),
      status: "open",
      dueAt,
      createdAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: { taskId: v.id("tasks"), title: v.string(), dueAt: v.optional(v.number()) },
  handler: async (ctx, { taskId, title, dueAt }) => {
    owned(await ctx.db.get(taskId), await requireUserId(ctx), "Follow-up");
    await ctx.db.patch(taskId, { title: cleanTitle(title), dueAt });
  },
});

export const setDone = mutation({
  args: { taskId: v.id("tasks"), done: v.boolean() },
  handler: async (ctx, { taskId, done }) => {
    owned(await ctx.db.get(taskId), await requireUserId(ctx), "Follow-up");
    await ctx.db.patch(taskId, {
      status: done ? "done" : "open",
      completedAt: done ? Date.now() : undefined,
    });
  },
});

export const remove = mutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    owned(await ctx.db.get(taskId), await requireUserId(ctx), "Follow-up");
    await ctx.db.delete(taskId);
  },
});
