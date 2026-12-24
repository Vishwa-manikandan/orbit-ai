import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

export type Overview = FunctionReturnType<typeof api.home.overview>;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

const plural = (count: number, one: string) =>
  `${WORDS[count] ?? count} ${one}${count === 1 ? "" : "s"}`;

const joined = (parts: string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

/** The brief on the home screen: only counts that are true right now. */
export function brief(data: Overview, now: number): string {
  const waiting = [
    data.approvals.count && plural(data.approvals.count, "approval"),
    data.inbox.waiting && plural(data.inbox.waiting, "email"),
    data.tasks.overdue && plural(data.tasks.overdue, "overdue follow-up"),
  ].filter((part) => typeof part === "string");

  const ahead = data.events.filter((event) => event.end > now).length;
  const meetings = ahead
    ? sentence(`you have ${plural(ahead, "meeting")} left today`)
    : data.events.length
      ? "Your meetings are done for today."
      : "";

  if (waiting.length) {
    const single =
      waiting.length === 1 && [data.approvals.count, data.inbox.waiting, data.tasks.overdue].includes(1);
    return [sentence(`${joined(waiting)} ${single ? "needs" : "need"} you today`), meetings]
      .filter(Boolean)
      .join(" ");
  }

  const open = data.tasks.open;
  if (open) {
    return [sentence(`nothing is late, and ${plural(open, "follow-up")} ${open === 1 ? "is" : "are"} open`), meetings]
      .filter(Boolean)
      .join(" ");
  }
  if (!data.google) {
    return "Connect Gmail and Calendar, and I'll tell you what needs you each day.";
  }
  return ["You're all caught up.", meetings].filter(Boolean).join(" ");
}

export function greeting(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

export function hourIn(ts: number, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(ts),
  );
}
