import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { isStaleRun, STALE_RUN_MS } from "./lib/runGuard";
import { DAY } from "./lib/time";

/**
 * Settles work that a crash or a deploy cut off, so no screen waits forever:
 * a request that stopped halfway fails, and an email whose sending was cut off
 * is marked as unclear. It is never sent again by itself.
 */
export const settleInterrupted = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const runs = await ctx.db
      .query("agentRuns")
      .withIndex("by_status", (q) =>
        q.eq("status", "running").lt("createdAt", now - STALE_RUN_MS),
      )
      .take(50);
    for (const run of runs.filter((item) => isStaleRun(item, now))) {
      const steps = await ctx.db
        .query("executions")
        .withIndex("by_run", (q) => q.eq("runId", run._id))
        .collect();
      for (const step of steps) {
        if (step.status !== "running" && step.status !== "awaiting_approval") continue;
        await ctx.db.patch(step._id, {
          status: "failed",
          error: "Interrupted before it finished.",
          completedAt: now,
        });
      }
      await ctx.runMutation(internal.agent.failRun, {
        runId: run._id,
        error: "This request was interrupted before it could finish.",
        userMessage: "I was interrupted before I could finish. Please ask me again.",
        errorCode: "internal",
      });
    }

    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_status", (q) =>
        q.eq("status", "sending").lt("sendingAt", now - STALE_RUN_MS),
      )
      .take(50);
    for (const draft of drafts) {
      await ctx.db.patch(draft._id, { status: "uncertain", sendingAt: undefined });
    }
    return null;
  },
});

/** Account emails hold one-time links and addresses, so copies are not kept. */
export const forgetAccountEmails = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.runMutation(components.resend.lib.cleanupOldEmails, { olderThan: 7 * DAY });
    await ctx.runMutation(components.resend.lib.cleanupAbandonedEmails, { olderThan: 28 * DAY });
    return null;
  },
});
