import { atHour, startOfDay, zonedTime } from "@/convex/lib/time";

/** `timeZone` is the user's own; without it the browser's zone is used. */
function format(ts: number, options: Intl.DateTimeFormatOptions, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(new Date(ts));
}

export const formatTime = (ts: number, timeZone?: string) =>
  format(ts, { hour: "numeric", minute: "2-digit" }, timeZone);

export const formatDay = (ts: number, timeZone?: string) =>
  format(ts, { weekday: "short", month: "short", day: "numeric" }, timeZone);

export const formatLongDay = (ts: number, timeZone?: string) =>
  format(ts, { weekday: "long", month: "long", day: "numeric" }, timeZone);

export const formatDateTime = (ts: number, timeZone?: string) =>
  format(
    ts,
    { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
    timeZone,
  );

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts;
  const minutes = Math.round(Math.abs(diff) / 60_000);
  if (minutes < 1) return "just now";
  const label =
    minutes < 60
      ? `${minutes}m`
      : minutes < 60 * 24
        ? `${Math.round(minutes / 60)}h`
        : `${Math.round(minutes / (60 * 24))}d`;
  return diff < 0 ? `in ${label}` : `${label} ago`;
}

/** "45 min", "1 h", "1 h 45 min". */
export function formatLength(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** "640 B", "12 KB", "3.4 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export type DueState = "overdue" | "today" | "upcoming" | "none";

export function dueState(dueAt: number | null | undefined, now: number, timeZone: string): DueState {
  if (dueAt === null || dueAt === undefined) return "none";
  if (dueAt < now) return "overdue";
  return dueAt < atHour(now, 1, 0, timeZone) ? "today" : "upcoming";
}

/** The day inside a sentence: "today" but "Mon, Dec 21". */
export function inlineDay(ts: number, now: number, timeZone: string): string {
  const name = dayName(ts, now, timeZone);
  return name.includes(" ") ? name : name.toLowerCase();
}

/** "Today", "Tomorrow" or "Yesterday", otherwise the date. */
export function dayName(ts: number, now: number, timeZone: string): string {
  const day = startOfDay(ts, timeZone);
  if (day === startOfDay(now, timeZone)) return "Today";
  if (day === atHour(now, 1, 0, timeZone)) return "Tomorrow";
  if (day === atHour(now, -1, 0, timeZone)) return "Yesterday";
  return formatDay(ts, timeZone);
}

/** The value a date input shows for an instant, on the user's calendar. */
export function toDateInput(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(ts));
}

/** The value a time input shows for an instant: "09:30". */
export function toTimeInput(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ts));
}

/** The instant a date input (and optional time input) means in the user's zone. */
export function fromDateInput(date: string, time: string, timeZone: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return zonedTime(year, month, day, hour, timeZone) + minute * 60_000;
}
