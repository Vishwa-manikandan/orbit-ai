"use client";

import { useMutation } from "convex/react";
import { Check } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { Badge, type BadgeVariant } from "./ui/badge";
import { dueState, type DueState } from "@/lib/format";

export function TaskCheck({
  id,
  title,
  done,
  onError,
}: {
  id: Id<"tasks">;
  title: string;
  done: boolean;
  onError?: (cause: unknown) => void;
}) {
  const setDone = useMutation(api.tasks.setDone);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={title}
      onClick={() => setDone({ taskId: id, done: !done }).catch((cause) => onError?.(cause))}
      // The circle is small, so the padding makes it easy to hit.
      className="-m-2 shrink-0 rounded-full p-2"
    >
      <span
        className={cn(
          "flex size-5 items-center justify-center rounded-full border transition-colors",
          done ? "border-ink bg-ink text-ink-contrast" : "border-faint bg-panel hover:border-ink",
        )}
      >
        {done && <Check className="size-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

const due: Record<Exclude<DueState, "none">, { label: string; variant: BadgeVariant }> = {
  overdue: { label: "Overdue", variant: "danger" },
  today: { label: "Today", variant: "amber" },
  upcoming: { label: "Upcoming", variant: "working" },
};

export function TaskBadge({
  done,
  dueAt,
  now,
  timeZone,
}: {
  done: boolean;
  dueAt?: number | null;
  now: number;
  timeZone: string;
}) {
  const state = dueState(dueAt, now, timeZone);
  if (!done && state === "none") return null;
  const meta =
    done || state === "none" ? { label: "Done", variant: "success" as const } : due[state];
  return (
    <Badge variant={meta.variant} dot>
      {meta.label}
    </Badge>
  );
}
