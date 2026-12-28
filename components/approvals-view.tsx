"use client";

import { useQuery } from "convex/react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { relativeTime } from "@/lib/format";
import { ApprovalCard } from "./approval-card";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Card, CardHeader, EmptyState, Skeleton } from "./ui/card";
import { StatusBadge } from "./ui/status";

const policy = [
  { what: "Read your email and calendar", ask: false },
  { what: "Write drafts and add follow-ups", ask: false },
  { what: "Send an email", ask: true },
  { what: "Add an event or invite people", ask: true },
];

export function ApprovalsView() {
  const { selectThread } = useThread();
  const data = useQuery(api.approvals.list);
  const router = useRouter();

  return (
    <>
      <PageHeader kicker="Nothing leaves without your yes" title="Approvals" />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="self-start">
          <CardHeader
            title={
              <>
                Waiting for you
                {Boolean(data?.pending.length) && (
                  <Badge variant="decision">{data?.pending.length}</Badge>
                )}
              </>
            }
          />
          <div className="mt-4 flex flex-col gap-3">
            {data === undefined && <Skeleton className="h-52" />}
            {data?.pending.map((approval) => (
              <ApprovalCard key={approval.id} approval={approval} />
            ))}
            {data?.pending.length === 0 && (
              <EmptyState icon={<ShieldCheck className="size-5" />} title="Nothing waiting">
                When Orbit wants to send an email or add an event for you, it stops here and shows
                you exactly what it is first.
              </EmptyState>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-3">
          <Card>
            <CardHeader title="What Orbit asks about" />
            <ul className="mt-3 space-y-3 text-sm">
              {policy.map((row) => (
                <li key={row.what} className="flex items-center justify-between gap-3">
                  <span className="text-fog">{row.what}</span>
                  <Badge variant={row.ask ? "decision" : "success"}>
                    {row.ask ? "Asks first" : "Automatic"}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Your decisions" />
            <ul className="mt-2 divide-y divide-line">
              {data?.decided.map((approval) => (
                <li key={approval.id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{approval.title}</p>
                    <p className="text-[13px] text-muted">
                      {relativeTime(approval.decidedAt ?? approval.requestedAt)}
                    </p>
                  </div>
                  <StatusBadge status={approval.status} />
                  <button
                    type="button"
                    onClick={() => {
                      selectThread(approval.threadId);
                      router.push("/chat");
                    }}
                    aria-label={`Open the conversation for ${approval.title}`}
                    className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-text"
                  >
                    <ArrowUpRight className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            {data?.decided.length === 0 && (
              <p className="mt-2 text-sm text-muted">None yet.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
