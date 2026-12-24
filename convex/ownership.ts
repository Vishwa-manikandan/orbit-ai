import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { owned } from "./lib/authz";

/** Action-side checks: actions can't touch the database directly. */
export const assertThreadAccess = internalQuery({
  args: { threadId: v.id("threads"), userId: v.id("users") },
  handler: async (ctx, { threadId, userId }) =>
    owned(await ctx.db.get(threadId), userId, "Conversation")._id,
});

export const assertRunAccess = internalQuery({
  args: { runId: v.id("agentRuns"), userId: v.id("users") },
  handler: async (ctx, { runId, userId }) => {
    const run = owned(await ctx.db.get(runId), userId, "Run");
    return { runId: run._id, threadId: run.threadId };
  },
});
