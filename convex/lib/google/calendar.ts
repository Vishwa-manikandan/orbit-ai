import { zonedTime } from "../time";
import { htmlToText } from "./gmail";

type GoogleTime = { dateTime?: string; date?: string };
export type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  htmlLink?: string;
  recurringEventId?: string;
  guestsCanModify?: boolean;
  organizer?: { self?: boolean };
  start?: GoogleTime;
  end?: GoogleTime;
  attendees?: {
    email?: string;
    displayName?: string;
    self?: boolean;
    resource?: boolean;
    responseStatus?: string;
  }[];
};

export type EventRecord = {
  externalId: string;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
  attendees: { name: string; email: string }[];
  description: string;
  editable: boolean;
  recurring: boolean;
  link?: string;
};

function toTimestamp(value: GoogleTime | undefined, timeZone: string): number | null {
  if (value?.dateTime) {
    const parsed = Date.parse(value.dateTime);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const match = value?.date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  // An all-day event has no zone of its own; it covers the user's local day.
  return zonedTime(Number(match[1]), Number(match[2]), Number(match[3]), 0, timeZone);
}

export function toEventRecord(event: GoogleEvent, timeZone: string): EventRecord | null {
  if (event.status === "cancelled") return null;
  if (event.attendees?.some((person) => person.self && person.responseStatus === "declined")) {
    return null;
  }
  const start = toTimestamp(event.start, timeZone);
  const end = toTimestamp(event.end, timeZone);
  if (start === null || end === null) return null;
  return {
    externalId: event.id,
    title: (event.summary || "Busy").slice(0, 300),
    start,
    end,
    allDay: Boolean(event.start?.date),
    location: (event.location || (event.hangoutLink ? "Google Meet" : "")).slice(0, 300),
    attendees: (event.attendees ?? [])
      .filter((person) => person.email && !person.resource && !person.self)
      .slice(0, 30)
      .map((person) => ({ name: person.displayName || person.email!, email: person.email! })),
    description: htmlToText(event.description ?? "").slice(0, 2_000),
    editable: event.organizer?.self === true || event.guestsCanModify === true,
    recurring: Boolean(event.recurringEventId),
    ...(event.htmlLink?.startsWith("https://") ? { link: event.htmlLink } : {}),
  };
}

/** Keeps what Google knows about guests who stay, such as whether they accepted. */
function withGuests(current: NonNullable<GoogleEvent["attendees"]>, guests: string[]) {
  const same = (a: string | undefined, b: string) => a?.toLowerCase() === b;
  return [
    ...current.filter(
      (person) =>
        person.self || person.resource || guests.some((email) => same(person.email, email)),
    ),
    ...guests
      .filter((email) => !current.some((person) => same(person.email, email)))
      .map((email) => ({ email })),
  ];
}

/** The body for creating or changing an event. Null clears the other form of a time. */
export function toGoogleEvent(
  event: {
    title: string;
    start: number;
    end: number;
    allDay: boolean;
    location: string;
    description?: string;
    guests?: string[];
  },
  timeZone: string,
  current: GoogleEvent["attendees"] = [],
) {
  const day = (ts: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(ts);
  const time = (ts: number) =>
    event.allDay
      ? { date: day(ts), dateTime: null, timeZone: null }
      : { dateTime: new Date(ts).toISOString(), timeZone, date: null };
  return {
    summary: event.title,
    location: event.location,
    start: time(event.start),
    end: time(event.end),
    ...(event.description === undefined ? {} : { description: event.description }),
    ...(event.guests ? { attendees: withGuests(current, event.guests) } : {}),
  };
}
