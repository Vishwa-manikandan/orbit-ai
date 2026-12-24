"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { atHour, startOfDay, startOfWeek } from "@/convex/lib/time";
import { messageOf } from "@/lib/errors";
import {
  dayName,
  formatDay,
  formatLength,
  formatTime,
  fromDateInput,
  toDateInput,
} from "@/lib/format";
import { prompts } from "@/lib/suggestions";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardHeader, EmptyState, Skeleton } from "./ui/card";
import { Field, Notice } from "./ui/field";
import { Modal } from "./ui/modal";

type Event = FunctionReturnType<typeof api.calendar.range>[number];

function AddEvent({
  day,
  timeZone,
  onClose,
}: {
  day: number;
  timeZone: string;
  onClose: (addedOn?: number) => void;
}) {
  const create = useMutation(api.calendar.create);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const start = fromDateInput(values.date, values.from, timeZone);
    const end = fromDateInput(values.date, values.to, timeZone);
    if (end <= start) return setError("The event has to end after it starts.");
    try {
      await create({
        title: values.title,
        start,
        end,
        location: values.location,
      });
      onClose(start);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  return (
    <Modal title="Add an event" onClose={() => onClose()}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" name="title" maxLength={200} required autoFocus />
        <Field
          label="Date"
          name="date"
          type="date"
          defaultValue={toDateInput(day, timeZone)}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" name="from" type="time" defaultValue="09:00" required />
          <Field label="To" name="to" type="time" defaultValue="10:00" required />
        </div>
        <Field label="Place, optional" name="location" maxLength={300} />
        <p className="text-[13px] text-muted">
          This stays in Orbit. It isn&apos;t added to Google Calendar.
        </p>
        <Notice>{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button onClick={() => onClose()}>Cancel</Button>
          <Button type="submit" variant="primary">
            Add event
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const tones = ["bg-lilac", "bg-mint", "bg-amber", "bg-sky"];

function EventRow({
  event,
  index,
  clash,
  now,
  timeZone,
  onError,
}: {
  event: Event;
  index: number;
  clash: boolean;
  now: number;
  timeZone: string;
  onError: (cause: unknown) => void;
}) {
  const remove = useMutation(api.calendar.remove);
  const past = event.end <= now;
  return (
    <li className="flex gap-3 rounded-2xl bg-panel p-4 shadow-soft">
      <span aria-hidden="true" className={cn("w-1 shrink-0 rounded-full", tones[index % 4])} />
      <div className="w-20 shrink-0 text-[13px] leading-5">
        {event.allDay ? (
          <p className="font-medium">All day</p>
        ) : (
          <>
            <p className="font-medium">{formatTime(event.start, timeZone)}</p>
            <p className="text-muted">{formatLength(event.end - event.start)}</p>
          </>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-medium break-words">{event.title}</h3>
        {(event.location || event.attendees.length > 0) && (
          <p className="text-[13px] break-words text-muted">
            {[event.location, event.attendees.map((person) => person.name).join(", ")]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
          {clash && (
            <Badge variant="danger">
              <TriangleAlert className="size-3" />
              Overlaps
            </Badge>
          )}
          {past && !event.allDay && <Badge>Done</Badge>}
          {event.source === "orbit" && <Badge variant="working">Added in Orbit</Badge>}
        </div>
      </div>
      {event.source === "orbit" && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${event.title}`}
          onClick={() => remove({ eventId: event._id }).catch(onError)}
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </li>
  );
}

export function CalendarView() {
  const timeZone = useMe().timeZone ?? "UTC";
  const now = useNow();
  const { ask } = useThread();
  const [day, setDay] = useState(() => startOfDay(now, timeZone));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weekStart = startOfWeek(day, timeZone);
  const days = useMemo(
    () => Array.from({ length: 8 }, (_, index) => atHour(weekStart, index, 0, timeZone)),
    [timeZone, weekStart],
  );
  const data = useQuery(api.calendar.range, { from: days[0], to: days[7] });
  const on = (index: number) =>
    data
      ?.filter((event) => event.start < days[index + 1] && event.end > days[index])
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start) ?? [];
  const selected = days.findIndex((start, index) => start <= day && day < days[index + 1]);
  const events = on(selected);
  const today = startOfDay(now, timeZone);
  const clashes = (event: Event) =>
    !event.allDay &&
    events.some(
      (other) =>
        other._id !== event._id &&
        !other.allDay &&
        other.start < event.end &&
        event.start < other.end,
    );

  return (
    <>
      <PageHeader
        kicker={`${formatDay(days[0], timeZone)} to ${formatDay(days[6], timeZone)}`}
        title="Calendar"
        actions={
          <Button variant="primary" className="h-11" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            Add event
          </Button>
        }
      />
      <Card>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous week"
            onClick={() => setDay(atHour(day, -7, 0, timeZone))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" onClick={() => setDay(today)}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next week"
            onClick={() => setDay(atHour(day, 7, 0, timeZone))}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Day">
          {days.slice(0, 7).map((start, index) => {
            const count = on(index).length;
            const active = index === selected;
            const [weekday, , date] = formatDay(start, timeZone).split(" ");
            return (
              <button
                key={start}
                type="button"
                aria-pressed={active}
                onClick={() => setDay(start)}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-0.5 rounded-2xl py-3 transition-colors",
                  active ? "bg-ink text-ink-contrast" : "bg-panel shadow-soft hover:bg-panel-2",
                )}
              >
                <span className="text-xs">{weekday.replace(",", "")}</span>
                <span className="text-xl font-light">{date}</span>
                <span className="sr-only">{count === 1 ? "1 event" : `${count} events`}</span>
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    count ? "bg-current" : "bg-transparent",
                    start === today && !count && "ring-1 ring-current",
                  )}
                />
              </button>
            );
          })}
        </div>
      </Card>
      <Card className="mt-3 flex-1">
        <CardHeader
          title={dayName(day, now, timeZone)}
          hint={events.length === 1 ? "1 event" : `${events.length} events`}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void ask(prompts.prepare)}
            >
              Prepare my next meeting
            </Button>
          }
        />
        <Notice className="mt-3">{error}</Notice>
        {data === undefined ? (
          <Skeleton className="mt-4 h-32" />
        ) : events.length ? (
          <ul className="mt-4 space-y-2">
            {events.map((event, index) => (
              <EventRow
                key={event._id}
                event={event}
                index={index}
                clash={clashes(event)}
                now={now}
                timeZone={timeZone}
                onError={(cause) => setError(messageOf(cause))}
              />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarDays className="size-5" />} title="Nothing planned">
            Events from Google Calendar show up here once it&apos;s connected.
          </EmptyState>
        )}
      </Card>
      {adding && (
        <AddEvent
          day={day}
          timeZone={timeZone}
          onClose={(addedOn) => {
            setAdding(false);
            if (addedOn) setDay(startOfDay(addedOn, timeZone));
          }}
        />
      )}
    </>
  );
}
