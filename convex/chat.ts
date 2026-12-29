import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireUserId } from "./lib/authz";

export const getThread = query({
  args: { threadId: v.id("threads") },
  handler: async (ctx, { threadId }) => {
    const userId = await requireUserId(ctx);
    const thread = await ctx.db.get(threadId);
    // Missing and not-yours look the same from the outside: no data leak.
    if (!thread || thread.userId !== userId) return null;

    const messages = await ctx.db
      .query("messages")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .order("asc")
      .collect();

    const runs: Record<
      string,
      {
        run: {
          id: string;
          status: "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";
          provider: string;
          prompt: string;
          summary?: string;
          error?: string;
          errorCode?: string;
          activity?: string;
          suggestions?: string[];
          turns?: number;
          cancelRequested?: boolean;
          createdAt: number;
          completedAt?: number;
          plan: { tool: string; args: unknown; rationale: string }[];
        };
        executions: {
          id: string;
          stepIndex: number;
          tool: string;
          args: unknown;
          status: "running" | "succeeded" | "failed" | "awaiting_approval" | "rejected";
          requiresApproval: boolean;
          result?: unknown;
          summary?: string;
          error?: string;
          durationMs?: number;
          attempts?: number;
          createdAt: number;
          completedAt?: number;
        }[];
        /** One run can ask more than once, for example to send two drafts. */
        approvals: {
          id: string;
          title: string;
          tool: string;
          detail: string;
          status: "pending" | "approved" | "rejected";
          requestedAt: number;
          decidedAt?: number;
        }[];
      }
    > = {};

    const runIds = [...new Set(messages.flatMap((m) => (m.runId ? [m.runId] : [])))];
    for (const runId of runIds) {
      const run = await ctx.db.get(runId);
      if (!run) continue;
      const executions = await ctx.db
        .query("executions")
        .withIndex("by_run", (q) => q.eq("runId", runId))
        .order("asc")
        .collect();
      const approvals = await ctx.db
        .query("approvals")
        .withIndex("by_run", (q) => q.eq("runId", runId))
        .collect();
      runs[runId] = {
        run: {
          id: run._id,
          status: run.status,
          provider: run.provider,
          prompt: run.prompt,
          summary: run.summary,
          error: run.error,
          errorCode: run.errorCode,
          activity: run.activity,
          suggestions: run.suggestions,
          turns: run.turns,
          cancelRequested: run.cancelRequested,
          createdAt: run.createdAt,
          completedAt: run.completedAt,
          plan: run.plan,
        },
        executions: executions.map((e) => ({
          id: e._id,
          stepIndex: e.stepIndex,
          tool: e.tool,
          args: e.args,
          status: e.status,
          requiresApproval: e.requiresApproval,
          result: e.result,
          summary: e.summary,
          error: e.error,
          durationMs: e.durationMs,
          attempts: e.attempts,
          createdAt: e.createdAt,
          completedAt: e.completedAt,
        })),
        approvals: approvals.map((approval) => ({
          id: approval._id,
          title: approval.title,
          tool: approval.tool,
          detail: approval.detail,
          status: approval.status,
          requestedAt: approval.requestedAt,
          decidedAt: approval.decidedAt,
        })),
      };
    }

    const pendingApprovals = Object.values(runs)
      .flatMap((r) => r.approvals)
      .filter((a) => a.status === "pending");

    return { thread, messages, runs, pendingApprovals };
  },
});
