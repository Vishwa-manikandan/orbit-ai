"use client";

import Link from "next/link";
import type { Overview } from "@/lib/brief";
import { inlineDay, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TaskBadge, TaskCheck } from "../task-check";
import { buttonVariants } from "../ui/button";
import { Card, CardHeader, EmptyState } from "../ui/card";

export function Priorities({ data, now }: { data: Overview; now: number }) {
  const { items, doneToday, open } = data.tasks;
  return (
    <Card className="col-span-2 lg:col-span-7">
      <CardHeader
        title="Today's priorities"
        hint={`${open} open · ${doneToday} done today`}
        action={
          <Link href="/tasks" className={buttonVariants({ variant: "outline", size: "sm" })}>
            See all
          </Link>
        }
      />
      {items.length ? (
        <ul className="mt-2 divide-y divide-line">
          {items.map((task) => {
            const done = task.status === "done";
            const when = done
              ? `Done at ${formatTime(task.completedAt ?? now, data.timeZone)}`
              : task.dueAt
                ? `Due ${inlineDay(task.dueAt, now, data.timeZone)}, ${formatTime(task.dueAt, data.timeZone)}`
                : "No due date";
            return (
              <li key={task.id} className="flex items-center gap-3 py-2.5">
                <TaskCheck id={task.id} title={task.title} done={done} />
                <div className="min-w-0 flex-1">
                  <h3
                    className={cn(
                      "truncate text-[15px]",
                      done ? "text-muted line-through" : "font-medium",
                    )}
                  >
                    {task.title}
                  </h3>
                  <p className="truncate text-[13px] text-muted">
                    {when}
                    {task.source && ` · ${task.source}`}
                  </p>
                </div>
                <TaskBadge done={done} dueAt={task.dueAt} now={now} timeZone={data.timeZone} />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title="Nothing on your list"
          action={
            <Link href="/tasks" className={buttonVariants({ variant: "primary" })}>
              Add a follow-up
            </Link>
          }
        >
          Add something to remember, or ask Orbit to remind you.
        </EmptyState>
      )}
    </Card>
  );
}
