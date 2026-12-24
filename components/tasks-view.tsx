"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { inlineDay, formatTime, fromDateInput, toDateInput } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { PageHeader } from "./page-header";
import { TaskBadge, TaskCheck } from "./task-check";
import { Button } from "./ui/button";
import { Card, CardHeader, EmptyState, Skeleton } from "./ui/card";
import { Field, Notice, inputClass } from "./ui/field";
import { Modal } from "./ui/modal";

type Task = FunctionReturnType<typeof api.tasks.list>["open"][number];

/** With only a date chosen, a follow-up is due at the end of the working day. */
const DUE_TIME = "18:00";

const time24 = (ts: number, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(ts);

function EditTask({ task, timeZone, onClose }: { task: Task; timeZone: string; onClose: () => void }) {
  const update = useMutation(api.tasks.update);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const date = String(values.get("date"));
    // Keep the time a reminder was set for, unless there was none.
    const time = task.dueAt ? time24(task.dueAt, timeZone) : DUE_TIME;
    try {
      await update({
        taskId: task._id,
        title: String(values.get("title")),
        dueAt: date ? fromDateInput(date, time, timeZone) : undefined,
      });
      onClose();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  return (
    <Modal title="Edit follow-up" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="What" name="title" defaultValue={task.title} maxLength={200} required />
        <Field
          label="Due"
          name="date"
          type="date"
          defaultValue={task.dueAt ? toDateInput(task.dueAt, timeZone) : ""}
        />
        <Notice>{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TasksView() {
  const timeZone = useMe().timeZone ?? "UTC";
  const now = useNow();
  const data = useQuery(api.tasks.list);
  const create = useMutation(api.tasks.create);
  const remove = useMutation(api.tasks.remove);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);

  const fail = (cause: unknown) => setError(messageOf(cause));

  async function add(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await create({
        title,
        dueAt: date ? fromDateInput(date, DUE_TIME, timeZone) : undefined,
      });
      setTitle("");
      setDate("");
    } catch (cause) {
      fail(cause);
    }
  }

  const row = (task: Task) => {
    const done = task.status === "done";
    const when = done
      ? `Done ${inlineDay(task.completedAt ?? now, now, timeZone)}`
      : task.dueAt
        ? `Due ${inlineDay(task.dueAt, now, timeZone)}, ${formatTime(task.dueAt, timeZone)}`
        : "No due date";
    return (
      <li key={task._id} className="flex items-center gap-3 py-3">
        <TaskCheck id={task._id} title={task.title} done={done} onError={fail} />
        <div className="min-w-0 flex-1">
          <h3 className={cn("text-[15px] break-words", done ? "text-muted line-through" : "font-medium")}>
            {task.title}
          </h3>
          <p className="text-[13px] text-muted">
            {when}
            {task.source && ` · ${task.source}`}
          </p>
        </div>
        <TaskBadge done={done} dueAt={task.dueAt} now={now} timeZone={timeZone} />
        <div className="flex">
          {!done && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Edit ${task.title}`}
              onClick={() => setEditing(task)}
            >
              <Pencil className="size-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${task.title}`}
            onClick={() => setDeleting(task)}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader
        kicker={data ? `${data.open.length} open` : "Loading"}
        title="Follow-ups"
      />
      <Card>
        <h2 className="sr-only">Open follow-ups</h2>
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Add something to follow up on"
            aria-label="New follow-up"
            maxLength={200}
            className={cn(inputClass, "min-w-52 flex-1")}
          />
          <input
            type="date"
            value={date}
            min={toDateInput(now, timeZone)}
            onChange={(event) => setDate(event.target.value)}
            aria-label="Due date, optional"
            className={cn(inputClass, "w-auto flex-1 sm:flex-none")}
          />
          <Button
            type="submit"
            variant="primary"
            className="h-11"
            disabled={!title.trim()}
          >
            <Plus className="size-4" />
            Add
          </Button>
        </form>
        <Notice className="mt-3">{error}</Notice>
        {data === undefined && <Skeleton className="mt-4 h-40" />}
        {data?.open.length === 0 && (
          <EmptyState icon={<ListChecks className="size-5" />} title="Nothing open">
            Add one above, or tell Orbit “Remind me to call the bank tomorrow”.
          </EmptyState>
        )}
        <ul className="mt-3 divide-y divide-line">{data?.open.map(row)}</ul>
      </Card>
      {Boolean(data?.done.length) && (
        <Card className="mt-3">
          <CardHeader title="Done" hint="The latest 50" />
          <ul className="mt-2 divide-y divide-line">{data?.done.map(row)}</ul>
        </Card>
      )}
      {editing && (
        <EditTask task={editing} timeZone={timeZone} onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <Modal title="Delete this follow-up?" onClose={() => setDeleting(null)}>
          <p className="text-sm text-muted">“{deleting.title}” will be gone for good.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                remove({ taskId: deleting._id }).catch(fail);
                setDeleting(null);
              }}
            >
              Delete
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
