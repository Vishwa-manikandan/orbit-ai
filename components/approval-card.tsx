"use client";

import { CalendarPlus, Loader2, Mail } from "lucide-react";
import type { Id } from "@/convex/_generated/dataModel";
import { relativeTime } from "@/lib/format";
import { useDecide } from "@/lib/use-decide";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/status";

export type ApprovalLike = {
  id: Id<"approvals">;
  title: string;
  tool: string;
  detail: string;
  status: "pending" | "approved" | "rejected";
  requestedAt: number;
  decidedAt?: number;
};

export function ApprovalIcon({ tool }: { tool: string }) {
  const Icon = tool.startsWith("calendar.") ? CalendarPlus : Mail;
  return <Icon className="size-4.5" strokeWidth={2} />;
}

function Message({ text }: { text: string }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="The full details"
      className="scrollbar-thin max-h-72 overflow-y-auto rounded-2xl bg-panel-2 px-4 py-3 text-sm leading-6 whitespace-pre-wrap text-fog"
    >
      {text}
    </div>
  );
}

export function ApprovalCard({
  approval,
  className,
  onSendAgain,
}: {
  approval: ApprovalLike;
  className?: string;
  /** Asks for the same thing again after it was declined. */
  onSendAgain?: (() => void) | null;
}) {
  const { submit, busy, error } = useDecide(approval);
  const pending = approval.status === "pending";
  const isEvent = approval.tool.startsWith("calendar.");

  return (
    <article
      data-testid="approval-card"
      className={cn("rounded-3xl bg-panel p-4 shadow-soft", className)}
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#e6c65c] to-[#a87a12] text-white">
          <ApprovalIcon tool={approval.tool} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-medium">{approval.title}</h3>
          <p className="text-[13px] text-muted">
            {pending || !approval.decidedAt
              ? `Asked ${relativeTime(approval.requestedAt)}`
              : `You ${approval.status === "approved" ? "approved" : "declined"} this ${relativeTime(approval.decidedAt)}`}
          </p>
        </div>
        <StatusBadge status={approval.status} />
      </div>

      <div className="mt-3">
        {pending ? (
          <Message text={approval.detail} />
        ) : (
          <details>
            <summary className="cursor-pointer text-[13px] text-muted hover:text-text">
              Show the details
            </summary>
            <div className="mt-2">
              <Message text={approval.detail} />
            </div>
          </details>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-rose">
          {error}
        </p>
      )}

      {pending && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={() => void submit("approved")}
            disabled={busy !== null}
          >
            {busy === "approved" && <Loader2 className="size-4 animate-spin" />}
            {isEvent ? "Approve and add" : "Approve and send"}
          </Button>
          <Button onClick={() => void submit("rejected")} disabled={busy !== null}>
            {busy === "rejected" && <Loader2 className="size-4 animate-spin" />}
            Decline
          </Button>
          <span className="text-[13px] text-muted">
            {isEvent ? "It's added as soon as you approve." : "It goes out as soon as you approve."}
          </span>
        </div>
      )}
      {approval.status === "rejected" && onSendAgain && (
        <Button size="sm" className="mt-3" onClick={onSendAgain}>
          Ask again
        </Button>
      )}
    </article>
  );
}
