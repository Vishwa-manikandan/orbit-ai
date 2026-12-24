import { Badge, type BadgeVariant } from "./badge";

const map: Record<string, { label: string; variant: BadgeVariant }> = {
  running: { label: "Working", variant: "working" },
  completed: { label: "Done", variant: "success" },
  succeeded: { label: "Done", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
  cancelled: { label: "Stopped", variant: "neutral" },
  awaiting_approval: { label: "Needs approval", variant: "decision" },
  approved: { label: "Approved", variant: "success" },
  rejected: { label: "Declined", variant: "neutral" },
  pending: { label: "Waiting", variant: "decision" },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const meta = map[status] ?? { label: status, variant: "neutral" as const };
  return (
    <Badge variant={meta.variant} className={className} dot>
      {meta.label}
    </Badge>
  );
}

export function statusTextClass(status: string): string {
  switch (status) {
    case "succeeded":
    case "completed":
    case "approved":
      return "text-mint";
    case "failed":
      return "text-rose";
    case "awaiting_approval":
    case "pending":
      return "text-decision";
    case "running":
      return "text-sky";
    default:
      return "text-faint";
  }
}
