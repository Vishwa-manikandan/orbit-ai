"use client";

import { useEffect, useRef } from "react";
import { atHour, startOfDay } from "@/convex/lib/time";
import { formatDay, formatTime, toTimeInput } from "@/lib/format";
import { lanes } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/card";
import type { CalendarEvent } from "./event-dialog";

const HOUR = 3_600_000;
const HOUR_HEIGHT = 52;
const FIRST_VISIBLE_HOUR = 7;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const COLUMNS = "grid grid-cols-[56px_repeat(7,minmax(0,1fr))]";

const tones = [
  "bg-decision-bg before:bg-lilac",
  "bg-done-bg before:bg-mint",
  "bg-review-bg before:bg-amber",
  "bg-working-bg before:bg-sky",
];
const tone = (event: CalendarEvent) =>
  tones[[...event.title].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];

const hourLabel = (hour: number) => `${((hour + 11) % 12) + 1} ${hour < 12 ? "AM" : "PM"}`;

/** Hours after midnight on the clock, so days with a clock change line up too. */
function clock(ts: number, timeZone: string): number {
  const [hour, minute] = toTimeInput(ts, timeZone).split(":").map(Number);
  return hour + minute / 60;
}

/** Side by side only where events really overlap. */
function columns(events: CalendarEvent[]) {
  const groups: CalendarEvent[][] = [];
  let end = 0;
  for (const event of [...events].sort((a, b) => a.start - b.start)) {
    if (!groups.length || event.start >= end) groups.push([]);
    groups[groups.length - 1].push(event);
    end = Math.max(end, event.end, event.start + HOUR / 2);
  }
  return groups.flatMap((group) => {
    const placed = lanes(group, HOUR / 2);
    const count = Math.max(...placed.map((item) => item.lane)) + 1;
    return placed.map((item) => ({ ...item, count }));
  });
}

/** Seven days side by side. The first of `days` starts the week, the eighth ends it. */
export function WeekGrid({
  days,
  events,
  now,
  timeZone,
  onOpen,
  onAdd,
}: {
  days: number[];
  events: CalendarEvent[] | undefined;
  now: number;
  timeZone: string;
  onOpen: (id: string) => void;
  onAdd: (at: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const today = startOfDay(now, timeZone);
  const week = days.slice(0, 7);
  const on = (index: number) =>
    events?.filter((event) => event.start < days[index + 1] && event.end > days[index]) ?? [];
  const hasAllDay = events?.some((event) => event.allDay);

  // Opens where the day is: a few hours before now this week, else the morning.
  const showsToday = today >= days[0] && today < days[7];
  const openAt = showsToday
    ? Math.max(0, clock(now, timeZone) - 3)
    : FIRST_VISIBLE_HOUR;
  const openAtRef = useRef(openAt);
  useEffect(() => {
    openAtRef.current = openAt;
  });
  useEffect(() => {
    scroller.current?.scrollTo({ top: openAtRef.current * HOUR_HEIGHT - 12 });
  }, [days]);

  return (
    <div className="mt-4 overflow-hidden rounded-2xl bg-panel shadow-soft" data-testid="week">
      <div className={cn(COLUMNS, "border-b border-line pr-[9px]")}>
        <span />
        {week.map((start) => {
          const [weekday, , date] = formatDay(start, timeZone).split(" ");
          return (
            <h2 key={start} className="flex flex-col items-center py-2.5">
              <span className="text-xs text-muted">{weekday.replace(",", "")}</span>
              <span
                aria-current={start === today ? "date" : undefined}
                className={cn(
                  "mt-0.5 flex size-8 items-center justify-center rounded-full text-[17px]",
                  start === today && "bg-ink text-ink-contrast",
                )}
              >
                {date}
              </span>
            </h2>
          );
        })}
      </div>
      {hasAllDay && (
        <div className={cn(COLUMNS, "border-b border-line py-1.5 pr-[9px]")}>
          <span className="pt-1 pr-2 text-right text-xs text-muted">All day</span>
          {week.map((start, index) => (
            <div key={start} className="min-w-0 space-y-1 px-1">
              {on(index)
                .filter((event) => event.allDay)
                .map((event) => (
                  <button
                    key={event._id}
                    type="button"
                    onClick={() => onOpen(event._id)}
                    className={cn(
                      "relative block h-7 w-full truncate rounded-lg pr-1.5 pl-3.5 text-left text-xs font-medium before:absolute before:inset-y-1.5 before:left-1.5 before:w-0.5 before:rounded-full",
                      tone(event),
                    )}
                  >
                    {event.title}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label="The week, hour by hour"
        className="scrollbar-thin relative h-[clamp(420px,calc(100dvh-20rem),900px)] overflow-y-scroll"
      >
        <div className={cn(COLUMNS, "relative")} style={{ height: 24 * HOUR_HEIGHT }}>
          <div aria-hidden="true">
            {HOURS.slice(1).map((hour) => (
              <span
                key={hour}
                className="absolute w-12 -translate-y-1/2 text-right text-xs text-muted"
                style={{ top: hour * HOUR_HEIGHT }}
              >
                {hourLabel(hour)}
              </span>
            ))}
          </div>
          {week.map((start, index) => {
            const timed = on(index).filter((event) => !event.allDay);
            return (
              <div
                key={start}
                className="relative border-l border-line-soft"
                style={{
                  backgroundImage: "linear-gradient(var(--line-soft) 1px, transparent 1px)",
                  backgroundSize: `100% ${HOUR_HEIGHT}px`,
                }}
                // A shortcut for the mouse. The keyboard has "Add event".
                onClick={(event) => {
                  if (event.target !== event.currentTarget) return;
                  const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
                  const half = Math.min(47, Math.max(0, Math.floor((y / HOUR_HEIGHT) * 2)));
                  onAdd(atHour(start, 0, Math.floor(half / 2), timeZone) + (half % 2) * (HOUR / 2));
                }}
              >
                {columns(timed).map(({ event, lane, count }) => {
                  const top = event.start <= start ? 0 : clock(event.start, timeZone);
                  const bottom = event.end >= days[index + 1] ? 24 : clock(event.end, timeZone);
                  const height = Math.max(bottom - top, 0.5) * HOUR_HEIGHT - 2;
                  return (
                    <button
                      key={event._id}
                      type="button"
                      onClick={() => onOpen(event._id)}
                      aria-label={`${event.title}, ${formatDay(start, timeZone)}, ${formatTime(event.start, timeZone)} to ${formatTime(event.end, timeZone)}`}
                      style={{
                        top: top * HOUR_HEIGHT + 1,
                        height,
                        left: `calc(${(lane / count) * 100}% + 2px)`,
                        width: `calc(${100 / count}% - 4px)`,
                      }}
                      className={cn(
                        "absolute flex flex-col overflow-hidden rounded-lg pr-1.5 pl-3.5 text-left text-xs leading-4 before:absolute before:inset-y-1.5 before:left-1.5 before:w-0.5 before:rounded-full hover:brightness-95",
                        height > 30 ? "py-1" : "justify-center",
                        tone(event),
                      )}
                    >
                      <span
                        className={cn("w-full font-medium", height > 60 ? "line-clamp-2" : "truncate")}
                      >
                        {event.title}
                      </span>
                      {height > 40 && (
                        <span className="w-full truncate text-fog">
                          {formatTime(event.start, timeZone)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {start === today && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 h-0.5 bg-[#ff3b6b] before:absolute before:-top-[3px] before:-left-1 before:size-2 before:rounded-full before:bg-[#ff3b6b]"
                    style={{ top: clock(now, timeZone) * HOUR_HEIGHT }}
                  />
                )}
              </div>
            );
          })}
        </div>
        {events === undefined && <Skeleton className="absolute inset-4" />}
      </div>
    </div>
  );
}
