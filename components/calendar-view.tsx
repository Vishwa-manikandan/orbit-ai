"use client";

import { useQuery } from "convex/react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "@/convex/_generated/api";
import { atHour, startOfDay, startOfWeek } from "@/convex/lib/time";
import { dayName, formatDay, formatLength, formatTime } from "@/lib/format";
import { prompts } from "@/lib/suggestions";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { EventDetails, EventForm, type CalendarEvent } from "./calendar/event-dialog";
import { WeekGrid } from "./calendar/week-grid";
import { ConnectGoogleButton } from "./google-connect";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardHeader, EmptyState, Skeleton } from "./ui/card";

const tones = ["bg-lilac", "bg-mint", "bg-amber", "bg-sky"];

function EventRow({
  event,
  index,
  clash,
  now,
  timeZone,
  onOpen,
}: {
  event: CalendarEvent;
  index: number;
  clash: boolean;
  now: number;
  timeZone: string;
  onOpen: () => void;
}) {
  const past = event.end <= now;
  const details = [event.location, event.attendees.map((person) => person.name).join(", ")]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full gap-3 rounded-2xl bg-panel p-4 text-left shadow-soft transition-colors hover:bg-panel-2"
      >
        <span aria-hidden="true" className={cn("w-1 shrink-0 rounded-full", tones[index % 4])} />
        <span className="w-20 shrink-0 text-[13px] leading-5">
          {event.allDay ? (
            <span className="font-medium">All day</span>
          ) : (
            <>
              <span className="block font-medium">{formatTime(event.start, timeZone)}</span>
              <span className="block text-muted">{formatLength(event.end - event.start)}</span>
            </>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium break-words">{event.title}</span>
          {details && <span className="block text-[13px] break-words text-muted">{details}</span>}
          <span className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
            {clash && (
              <Badge variant="danger">
                <TriangleAlert className="size-3" />
                Overlaps
              </Badge>
            )}
            {past && !event.allDay && <Badge>Done</Badge>}
          </span>
        </span>
      </button>
    </li>
  );
}

const DESKTOP = "(min-width: 1024px)";
type View = "week" | "day";

export function CalendarView() {
  const timeZone = useMe().timeZone ?? "UTC";
  const now = useNow();
  const { ask } = useThread();
  const [day, setDay] = useState(() => startOfDay(now, timeZone));
  // This screen renders only in the browser, after signing in.
  const [view, setView] = useState<View>(() =>
    window.matchMedia(DESKTOP).matches ? "week" : "day",
  );
  const [open, setOpen] = useState<
    { kind: "form"; at?: number; event?: CalendarEvent } | { kind: "details"; id: string } | null
  >(null);
  const google = useQuery(api.google.status);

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
  const clashes = (event: CalendarEvent) =>
    !event.allDay &&
    events.some(
      (other) =>
        other._id !== event._id &&
        !other.allDay &&
        other.start < event.end &&
        event.start < other.end,
    );

  const shown = open?.kind === "details" ? data?.find((event) => event._id === open.id) : undefined;

  return (
    <>
      <PageHeader
        kicker={`${formatDay(days[0], timeZone)} to ${formatDay(days[6], timeZone)}`}
        title="Calendar"
        actions={
          <Button variant="primary" className="h-11" onClick={() => setOpen({ kind: "form" })}>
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
          <div
            className="ml-auto hidden gap-1 rounded-full bg-panel-2 p-1 lg:flex"
            role="group"
            aria-label="View"
          >
            {(["week", "day"] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant={view === value ? "primary" : "ghost"}
                aria-pressed={view === value}
                onClick={() => setView(value)}
              >
                {value === "week" ? "Week" : "Day"}
              </Button>
            ))}
          </div>
        </div>
        {view === "week" ? (
          <WeekGrid
            days={days}
            events={data}
            now={now}
            timeZone={timeZone}
            onOpen={(id) => setOpen({ kind: "details", id })}
            onAdd={(at) => setOpen({ kind: "form", at })}
          />
        ) : (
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
        )}
      </Card>
      {view === "day" && (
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
                onOpen={() => setOpen({ kind: "details", id: event._id })}
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<CalendarDays className="size-5" />}
            title="Nothing planned"
            action={google?.available && !google.connection && <ConnectGoogleButton />}
          >
            {google && !google.connection
              ? "Events from Google Calendar show up here once it's connected."
              : undefined}
          </EmptyState>
        )}
      </Card>
      )}
      {open?.kind === "form" && (
        <EventForm
          event={open.event}
          start={open.at ?? atHour(day, 0, 9, timeZone)}
          timeZone={timeZone}
          google={google?.connection ?? null}
          onClose={(savedOn) => {
            setOpen(null);
            if (savedOn) setDay(startOfDay(savedOn, timeZone));
          }}
        />
      )}
      {shown && (
        <EventDetails
          event={shown}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onEdit={() => setOpen({ kind: "form", event: shown })}
        />
      )}
    </>
  );
}
