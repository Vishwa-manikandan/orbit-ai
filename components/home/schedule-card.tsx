import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { hourIn, type Overview } from "@/lib/brief";
import { formatLength, formatTime, initials } from "@/lib/format";
import { lanes } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { buttonVariants } from "../ui/button";
import { Card, CardHeader } from "../ui/card";

const HOUR = 3_600_000;
const LANE_HEIGHT = 40;

const tones = [
  "bg-decision-bg before:bg-lilac",
  "bg-done-bg before:bg-mint",
  "bg-review-bg before:bg-amber",
  "bg-working-bg before:bg-sky",
];

/** Rounds to whole hours around the working day and anything outside it. */
function bounds(data: Overview): { from: number; to: number } {
  const starts = data.events.map((event) => event.start);
  const ends = data.events.map((event) => event.end);
  const dayEnd = data.dayStart + 24 * HOUR;
  const from = Math.max(data.dayStart, Math.min(data.dayStart + 8 * HOUR, ...starts));
  const to = Math.min(dayEnd, Math.max(data.dayStart + 18 * HOUR, ...ends));
  const floor = data.dayStart + Math.floor((from - data.dayStart) / HOUR) * HOUR;
  const ceil = data.dayStart + Math.ceil((to - data.dayStart) / HOUR) * HOUR;
  return { from: floor, to: ceil };
}

function Timeline({ data, now }: { data: Overview; now: number }) {
  const { from, to } = bounds(data);
  const span = to - from;
  const place = (ts: number) => `${(Math.min(Math.max(ts - from, 0), span) / span) * 100}%`;
  const step = span / HOUR > 14 ? 4 : 2;
  const marks = [];
  for (let ts = from; ts <= to; ts += step * HOUR) marks.push(ts);
  // Short events still need room for their name, so they reserve an hour.
  const placed = lanes(data.events, HOUR).filter((item) => item.lane < 3);
  const rows = Math.max(1, ...placed.map((item) => item.lane + 1));
  const showNow = now >= from && now <= to;

  return (
    <div className="mt-9 hidden sm:block" aria-hidden="true">
      <div className="relative" style={{ height: rows * LANE_HEIGHT + 8 }}>
        {placed.map(({ event, lane }, index) => (
          <div
            key={event.id}
            style={{
              // A late event keeps room for its name inside the card.
              left: `min(${place(event.start)}, calc(100% - 6rem))`,
              width: `calc(${place(event.end)} - ${place(event.start)})`,
              top: lane * LANE_HEIGHT,
            }}
            className={cn(
              "absolute flex h-9 min-w-24 items-center overflow-hidden rounded-xl pr-2 pl-4 text-xs font-medium before:absolute before:inset-y-2 before:left-2 before:w-0.5 before:rounded-full",
              tones[index % tones.length],
              event.end <= now && "opacity-60",
            )}
          >
            <span className="truncate">{event.title}</span>
          </div>
        ))}
        {showNow && (
          <div className="absolute -top-5 bottom-0 w-px bg-text" style={{ left: place(now) }}>
            <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-now px-2 py-0.5 text-xs font-medium whitespace-nowrap text-[#111214]">
              Now {formatTime(now, data.timeZone)}
            </span>
          </div>
        )}
      </div>
      <div className="border-t-2 border-dotted border-panel-3" />
      <div className="relative mt-1.5 h-4 text-xs text-muted">
        {marks.map((ts) => (
          <span
            key={ts}
            className={cn(
              "absolute whitespace-nowrap",
              ts === from ? "" : ts === to ? "-translate-x-full" : "-translate-x-1/2",
            )}
            style={{ left: place(ts) }}
          >
            {((hourIn(ts, data.timeZone) + 11) % 12) + 1} {hourIn(ts, data.timeZone) < 12 ? "AM" : "PM"}
          </span>
        ))}
      </div>
    </div>
  );
}

const avatarTones = ["bg-late-bg text-rose", "bg-working-bg text-sky", "bg-done-bg text-mint"];

export function ScheduleCard({ data, now }: { data: Overview; now: number }) {
  const done = data.events.filter((event) => event.end <= now).length;
  const next = data.events.find((event) => event.end > now);
  const live = next && next.start <= now;
  const count = data.events.length;

  return (
    <Card className="flex flex-col col-span-2 lg:col-span-6">
      <CardHeader
        title="Schedule"
        hint={`Today · ${count === 1 ? "1 meeting" : `${count} meetings`}${done ? ` · ${done} done` : ""}`}
        action={
          <Link href="/calendar" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Open calendar
          </Link>
        }
      />
      <Timeline data={data} now={now} />
      <div className="mt-auto pt-3">
        {next ? (
          <div className="flex items-center gap-3 rounded-2xl bg-panel p-2.5 shadow-soft">
            <span className="flex h-10 min-w-14 items-center justify-center rounded-xl bg-ink px-2 text-[13px] font-medium whitespace-nowrap text-ink-contrast">
              {formatTime(next.start, data.timeZone)}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[15px] font-medium">
                {live ? "Now" : "Next"}: {next.title}
              </h3>
              <p className="truncate text-[13px] text-muted">
                {live ? `${formatLength(next.end - now)} left` : `in ${formatLength(next.start - now)}`}
                {next.location && ` · ${next.location}`}
              </p>
            </div>
            {next.attendees.length > 0 && (
              <div
                role="img"
                aria-label={`With ${next.attendees.join(", ")}`}
                className="flex shrink-0 -space-x-1.5"
              >
                {next.attendees.slice(0, 3).map((name, index) => (
                  <span
                    key={`${name}-${index}`}
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-xs font-medium ring-2 ring-panel",
                      avatarTones[index],
                    )}
                  >
                    {initials(name).slice(0, 1)}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="flex items-center gap-2.5 rounded-2xl bg-panel p-4 text-sm text-muted shadow-soft">
            <CalendarDays className="size-4 shrink-0" />
            {count ? "That was the last meeting today." : "No meetings today."}
          </p>
        )}
      </div>
    </Card>
  );
}
