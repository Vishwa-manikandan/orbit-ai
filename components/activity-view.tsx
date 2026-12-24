"use client";

import { useQuery } from "convex/react";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Loader2,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatDateTime, relativeTime } from "@/lib/format";
import { toolLabel } from "@/lib/tool-meta";
import type { ActivityRun } from "@/lib/view-types";
import { cn } from "@/lib/utils";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardHeader, EmptyState, Skeleton } from "./ui/card";
import { StatusBadge, statusTextClass } from "./ui/status";

const filters = [
  { key: "all", label: "All" },
  { key: "completed", label: "Done" },
  { key: "failed", label: "Failed" },
  { key: "awaiting_approval", label: "Waiting" },
] as const;

function pretty(value: unknown): string {
  try {
    const json = JSON.stringify(value, null, 2);
    if (!json) return "—";
    return json.length > 1400 ? `${json.slice(0, 1400)}\n…` : json;
  } catch {
    return String(value);
  }
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <Card className="p-4">
      <h2 className="text-[13px] text-muted">{label}</h2>
      <p className="mt-1.5 text-3xl font-light tracking-tight">{value}</p>
      <p className="mt-1 text-[13px] text-muted">{sub}</p>
    </Card>
  );
}

const auditLabels: Record<string, { label: string; tone?: string }> = {
  "run.started": { label: "Request started" },
  "run.completed": { label: "Request finished", tone: "text-mint" },
  "run.failed": { label: "Request failed", tone: "text-rose" },
  "run.cancelled": { label: "Request stopped" },
  "tool.succeeded": { label: "Step done", tone: "text-mint" },
  "tool.failed": { label: "Step failed", tone: "text-rose" },
  "approval.requested": { label: "Asked for approval", tone: "text-decision" },
  "approval.granted": { label: "You approved", tone: "text-mint" },
  "approval.rejected": { label: "You declined" },
  "email.send_requested": { label: "You pressed send" },
  "integration.connected": { label: "Connected" },
  "integration.disconnected": { label: "Disconnected" },
};

function AuditRow({
  action,
  subject,
  createdAt,
}: {
  action: string;
  subject: string;
  createdAt: number;
}) {
  const { label, tone } = auditLabels[action] ?? { label: action };
  return (
    <div className="flex items-start gap-2.5 py-2">
      <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full bg-current", tone)} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{label}</p>
        <p className="truncate text-[13px] text-muted">{toolLabel(subject)}</p>
      </div>
      <span className="shrink-0 text-xs text-faint">{relativeTime(createdAt)}</span>
    </div>
  );
}

function RunCard({ run }: { run: ActivityRun }) {
  const [open, setOpen] = useState(false);
  const { selectThread } = useThread();
  const router = useRouter();
  const duration = run.executions.reduce((sum, execution) => sum + (execution.durationMs ?? 0), 0);
  const failedSteps = run.executions.filter((e) => e.status === "failed").length;

  const openThread = () => {
    selectThread(run.threadId as Id<"threads">);
    router.push("/chat");
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border bg-panel transition-colors",
        open ? "border-line" : "border-line-soft hover:border-line",
      )}
    >
      <div className="flex items-start gap-3 p-3.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-expanded={open}
          data-testid="run-row"
        >
          <span
            className={cn(
              "mt-1 flex size-6 shrink-0 items-center justify-center rounded-full border",
              run.status === "failed"
                ? "border-rose/20 bg-rose/[0.06] text-rose"
                : run.status === "awaiting_approval"
                  ? "border-amber/20 bg-amber/[0.06] text-amber"
                  : run.status === "running"
                    ? "border-lilac/20 bg-lilac/[0.06] text-lilac"
                    : "border-mint/20 bg-mint/[0.06] text-mint",
            )}
          >
            {run.status === "failed" ? (
              <XCircle className="size-3.5" />
            ) : run.status === "awaiting_approval" ? (
              <ShieldAlert className="size-3.5" />
            ) : run.status === "running" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[13px] font-medium text-text">{run.prompt}</span>
              <StatusBadge status={run.status} />
              {failedSteps > 0 && (
                <Badge variant="danger">
                  {failedSteps} failed step{failedSteps === 1 ? "" : "s"}
                </Badge>
              )}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs  text-faint">
              <span>{relativeTime(run.createdAt)}</span>
              <span>·</span>
              <span className="max-w-[180px] truncate">{run.threadTitle}</span>
              {typeof run.turns === "number" && run.turns > 1 && (
                <>
                  <span>·</span>
                  <span>{run.turns} turns</span>
                </>
              )}
              <span>·</span>
              <span>
                {run.executions.length} step{run.executions.length === 1 ? "" : "s"}
              </span>
              {duration > 0 && (
                <>
                  <span>·</span>
                  <span>{duration} ms</span>
                </>
              )}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="mt-0.5 flex size-6 items-center justify-center rounded-md text-faint transition hover:bg-hover hover:text-muted"
          aria-label={open ? "Collapse run" : "Expand run"}
        >
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="border-t border-line bg-canvas/30 px-3.5 py-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <div>
              <p className="mono-label mb-2">Steps</p>
              <div className="flex flex-col gap-2">
                {run.executions.map((execution) => (
                  <div
                    key={execution.id}
                    className="rounded-lg border border-line bg-panel-2 p-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "size-1.5 rounded-full bg-current",
                          statusTextClass(execution.status),
                        )}
                      />
                      <span className="text-xs font-medium text-fog">
                        {toolLabel(execution.tool)}
                      </span>
                      {execution.requiresApproval && <Badge variant="amber">Approval</Badge>}
                      {(execution.attempts ?? 1) > 1 && (
                        <Badge variant="amber">{execution.attempts} attempts</Badge>
                      )}
                      <span className="ml-auto text-xs text-faint">
                        {execution.durationMs !== undefined ? `${execution.durationMs}ms` : ""}
                      </span>
                    </div>
                    {execution.summary && (
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted">
                        {execution.summary.replace(/\*\*/g, "")}
                      </p>
                    )}
                    {execution.error && (
                      <p className="mt-1.5 rounded border border-rose/20 bg-rose/[0.05] px-2 py-1 text-xs text-rose">
                        {execution.error}
                      </p>
                    )}
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-xs  text-faint hover:text-muted">
                        Details
                      </summary>
                      <div className="mt-1.5 grid gap-1.5">
                        <pre className="scrollbar-thin max-h-40 overflow-auto rounded border border-line bg-canvas/80 p-2 text-xs leading-relaxed text-muted">
                          {pretty(execution.args)}
                        </pre>
                        {execution.result !== undefined && (
                          <pre className="scrollbar-thin max-h-40 overflow-auto rounded border border-line bg-canvas/80 p-2 text-xs leading-relaxed text-muted">
                            {pretty(execution.result)}
                          </pre>
                        )}
                      </div>
                    </details>
                  </div>
                ))}
                {run.executions.length === 0 && (
                  <p className="text-xs text-faint">No steps were needed.</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <p className="mono-label mb-2">Outcome</p>
                <div className="rounded-lg border border-line bg-panel-2 p-2.5">
                  <p className="text-xs leading-relaxed text-muted">
                    {run.summary?.replace(/\*\*/g, "") ??
                      run.error ??
                      "No result yet."}
                  </p>
                  <p className="mt-2 text-xs  text-faint">
                    Started {formatDateTime(run.createdAt)}
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" className="self-start" onClick={openThread}>
                Open conversation
                <ArrowUpRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityView() {
  const data = useQuery(api.activity.list, { limit: 30 });
  const [filter, setFilter] = useState<(typeof filters)[number]["key"]>("all");
  const matching = (key: typeof filter) =>
    data?.runs.filter((run) => key === "all" || run.status === key) ?? [];
  const runs = matching(filter);

  return (
    <>
      <PageHeader kicker="Everything Orbit did for you" title="Activity" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today" value={data?.stats.runsToday ?? "–"} sub="Requests handled" />
        <StatCard
          label="Finished"
          value={data?.stats.successRate != null ? `${data.stats.successRate}%` : "–"}
          sub="Of finished and failed requests"
        />
        <StatCard label="Waiting" value={data?.stats.awaiting ?? "–"} sub="Need your approval" />
        <StatCard label="Failed" value={data?.stats.failed ?? "–"} sub="Stopped by a problem" />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter requests">
            {filters.map((item) => (
              <Button
                key={item.key}
                size="sm"
                variant={filter === item.key ? "primary" : "ghost"}
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
              >
                {item.label} {matching(item.key).length}
              </Button>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            {data === undefined && [0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}
            {runs.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
            {data && runs.length === 0 && (
              <EmptyState icon={<Activity className="size-5" />} title="Nothing here yet">
                Ask Orbit for something and every step it takes will be listed here.
              </EmptyState>
            )}
          </div>
        </Card>
        <Card className="self-start">
          <CardHeader title="History" hint="A permanent record of decisions and changes" />
          <div
            tabIndex={0}
            role="region"
            aria-label="History"
            className="scrollbar-thin mt-3 max-h-[540px] overflow-y-auto"
          >
            {data?.audit.map((event) => (
              <AuditRow
                key={event._id}
                action={event.action}
                subject={event.subject}
                createdAt={event.createdAt}
              />
            ))}
            {data?.audit.length === 0 && <p className="py-3 text-sm text-muted">Empty so far.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
