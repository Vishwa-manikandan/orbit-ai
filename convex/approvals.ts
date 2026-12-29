import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";

async function describe(ctx: QueryCtx, approval: Doc<"approvals">) {
  const run = await ctx.db.get(approval.runId);
  const thread = run ? await ctx.db.get(run.threadId) : null;
  if (!run || !thread) return null;
  return {
    id: approval._id,
    title: approval.title,
    detail: approval.detail,
    tool: approval.tool,
    status: approval.status,
    requestedAt: approval.requestedAt,
    decidedAt: approval.decidedAt,
    runId: approval.runId,
    threadId: run.threadId,
    threadTitle: thread.title,
    prompt: run.prompt,
  };
}

async function byStatus(
  ctx: QueryCtx,
  userId: Doc<"users">["_id"],
  status: Doc<"approvals">["status"],
  limit: number,
) {
  const docs = await ctx.db
    .query("approvals")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", status))
    .order("desc")
    .take(limit);
  const items = await Promise.all(docs.map((doc) => describe(ctx, doc)));
  return items.filter((item) => item !== null);
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const [pending, approved, rejected] = await Promise.all([
      byStatus(ctx, userId, "pending", 20),
      byStatus(ctx, userId, "approved", 12),
      byStatus(ctx, userId, "rejected", 12),
    ]);
    return {
      // Oldest request first: it has been waiting longest.
      pending: pending.reverse(),
      decided: [...approved, ...rejected]
        .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
        .slice(0, 12),
    };
  },
});

export const pendingCount = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const pending = await ctx.db
      .query("approvals")
      .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "pending"))
      .take(50);
    return pending.length;
  },
});

export const decide = mutation({
  args: {
    approvalId: v.id("approvals"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
  },
  handler: async (ctx, { approvalId, decision }) => {
    const userId = await requireUserId(ctx);
    // Authorization first: someone else's decision must not touch it.
    const approval = owned(await ctx.db.get(approvalId), userId, "Approval");
    if (approval.status !== "pending") {
      throw new ConvexError("This approval was already decided.");
    }

    const now = Date.now();
    await ctx.db.patch(approvalId, { status: decision, decidedAt: now });
    await ctx.db.insert("auditEvents", {
      userId,
      actor: "user",
      action: decision === "approved" ? "approval.granted" : "approval.rejected",
      subject: approval.title,
      subjectId: approval._id,
      detail:
        decision === "approved"
          ? "Approved. Execution resumed."
          : "Declined. The tool was not executed.",
      createdAt: now,
    });

    if (decision === "approved") {
      // The server carries on by itself: closing the tab must not lose an approval.
      // Marked as running here, so a crash is noticed and cleaned up like any other.
      await ctx.db.patch(approval.runId, {
        status: "running",
        activity: "Running the approved action…",
        resumedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.orchestrator.resumeApproved, {
        runId: approval.runId,
      });
      return { status: decision };
    }

    await ctx.db.patch(approval.executionId, {
      status: "rejected",
      completedAt: now,
      error: "Rejected by user.",
    });
    const run = await ctx.db.get(approval.runId);
    if (run) {
      await ctx.db.patch(run._id, {
        status: "completed",
        summary: `Declined: ${approval.title}`,
        activity: undefined,
        completedAt: now,
      });
      await ctx.db.insert("messages", {
        threadId: run.threadId,
        role: "assistant",
        content: `Cancelled — **${approval.title}** was not executed. No changes were made.`,
        runId: run._id,
        approvalId,
        createdAt: now,
      });
      await ctx.db.patch(run.threadId, { updatedAt: now });
    }
    return { status: decision };
  },
});
