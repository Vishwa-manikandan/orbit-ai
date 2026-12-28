"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { Overview } from "@/lib/brief";
import { relativeTime } from "@/lib/format";
import { useDecide } from "@/lib/use-decide";
import { ApprovalIcon } from "../approval-card";
import { Badge } from "../ui/badge";
import { Button, buttonVariants } from "../ui/button";
import { Card, CardHeader } from "../ui/card";

type Approval = Overview["approvals"]["items"][number];

function PendingApproval({ approval }: { approval: Approval }) {
  const { submit, busy, error } = useDecide(approval);
  return (
    <div className="rounded-2xl bg-panel p-3 shadow-soft">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#e6c65c] to-[#a87a12] text-white">
          <ApprovalIcon tool={approval.tool} />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-medium">{approval.title}</h3>
          <p className="text-[13px] text-muted">Asked {relativeTime(approval.requestedAt)}</p>
        </div>
      </div>
      {/* The whole message is here: nobody should approve words they can't read. */}
      <div
        tabIndex={0}
        role="region"
        aria-label="What you are approving"
        className="scrollbar-thin my-2.5 max-h-[104px] overflow-y-auto rounded-2xl bg-panel-2 px-3 py-2 text-[13px] leading-5 whitespace-pre-wrap text-fog"
      >
        {approval.detail.replace(/\n{2,}/g, "\n")}
      </div>
      {error && (
        <p role="alert" className="mb-2 text-[13px] text-rose">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="primary"
          onClick={() => void submit("approved")}
          disabled={busy !== null}
        >
          {busy === "approved" && <Loader2 className="size-4 animate-spin" />}
          Approve
        </Button>
        <Link href="/approvals" className={buttonVariants({ variant: "secondary" })}>
          Review
        </Link>
      </div>
    </div>
  );
}

export function ApprovalsCard({ data }: { data: Overview }) {
  const [first, second] = data.approvals.items;
  return (
    <Card className="flex flex-col p-4 col-span-2 lg:col-span-4">
      <CardHeader
        className="mb-3 px-1 pt-1"
        title={
          <>
            Needs your approval
            {data.approvals.count > 0 && (
              <Badge variant="decision" className="px-2 py-0.5">
                {data.approvals.count}
              </Badge>
            )}
          </>
        }
        action={
          <Link href="/approvals" className="text-[13px] leading-6 text-muted hover:text-text">
            View all
          </Link>
        }
      />
      {first ? (
        <>
          <PendingApproval key={first.id} approval={first} />
          {second && (
            <p className="mt-3 truncate px-1 text-[13px] text-muted">
              +{data.approvals.count - 1} more · {second.title}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-panel p-5 text-center shadow-soft">
          <ShieldCheck className="size-6 text-mint" strokeWidth={1.7} />
          <p className="mt-2 text-[15px] font-medium">Nothing waiting</p>
          <p className="mt-0.5 max-w-60 text-[13px] text-muted">
            Orbit stops here before it sends an email or adds an event.
          </p>
        </div>
      )}
    </Card>
  );
}
