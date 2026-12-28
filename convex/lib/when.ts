import { atHour, localParts, startOfDay, zonedTime } from "./time";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

export type When = {
  /** Midnight of the named day, on the user's calendar. */
  day?: number;
  /** Minutes after midnight. */
  minutes?: number;
  durationMinutes?: number;
  /** The text without the words that named a day, a time or a length. */
  rest: string;
};

/**
 * Finds a day, a time and a length in a short request: "tomorrow at 3pm for 45
 * minutes", "on Friday at 10:30", "January 5 at noon". It understands a fixed
 * set of forms and leaves out anything else, so nothing is guessed.
 */
export function parseWhen(text: string, now: number, timeZone: string): When {
  let rest = ` ${text} `;
  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const match = rest.match(pattern);
    if (match) rest = rest.replace(match[0], " ");
    return match;
  };
  const when: When = { rest: "" };

  const length = take(/\bfor (\d+|an?|half an|one|two|three)\s*(minutes?|mins?|hours?|hrs?|h)\b/i);
  if (length) {
    const words: Record<string, number> = { a: 1, an: 1, "half an": 0.5, one: 1, two: 2, three: 3 };
    const amount = words[length[1].toLowerCase()] ?? Number(length[1]);
    when.durationMinutes = Math.round(amount * (/^h/i.test(length[2]) ? 60 : 1));
  }

  const clock =
    take(/\b(?:at |@ ?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) ??
    take(/\b(?:at |@ ?)?([01]?\d|2[0-3]):([0-5]\d)\b/i) ??
    take(/\bat (\d{1,2})\b(?!\s*(?:st|nd|rd|th|[-/]))/i);
  if (clock) {
    let hour = Number(clock[1]);
    const half = clock[3]?.toLowerCase();
    if (half) hour = (hour % 12) + (half === "pm" ? 12 : 0);
    // "at 3" in a working day means the afternoon.
    else if (clock[2] === undefined && hour >= 1 && hour <= 6) hour += 12;
    const minutes = hour * 60 + Number(clock[2] ?? 0);
    if (minutes < 24 * 60) when.minutes = minutes;
  } else if (take(/\b(?:at )?(?:noon|midday)\b/i)) {
    when.minutes = 12 * 60;
  }

  const today = localParts(now, timeZone);
  const iso = take(/\b(?:on )?(\d{4})-(\d{2})-(\d{2})\b/i);
  const named =
    take(new RegExp(`\\b(?:on )?(?:the )?${MONTH}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i")) ?? null;
  const reversed = named
    ? null
    : take(new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}\\b`, "i"));
  const weekday = take(
    new RegExp(`\\b(?:(?:on|this|next|coming) )*(${WEEKDAYS.join("|")})\\b`, "i"),
  );

  if (iso) {
    when.day = zonedTime(Number(iso[1]), Number(iso[2]), Number(iso[3]), 0, timeZone);
  } else if (named || reversed) {
    const name = (named ? named[1] : reversed![2]).slice(0, 3).toLowerCase();
    const month = MONTHS.indexOf(name) + 1;
    const date = Number(named ? named[2] : reversed![1]);
    const at = (year: number) => zonedTime(year, month, date, 0, timeZone);
    // A date without a year is the next one to come.
    when.day = at(today.year) < startOfDay(now, timeZone) ? at(today.year + 1) : at(today.year);
  } else if (weekday) {
    const ahead = (WEEKDAYS.indexOf(weekday[1].toLowerCase()) - today.weekday + 7) % 7 || 7;
    when.day = atHour(now, ahead, 0, timeZone);
  } else if (take(/\bday after tomorrow\b/i)) {
    when.day = atHour(now, 2, 0, timeZone);
  } else if (take(/\btomorrow\b/i)) {
    when.day = atHour(now, 1, 0, timeZone);
  } else if (take(/\bnext week\b/i)) {
    when.day = atHour(now, 7, 0, timeZone);
  } else if (take(/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i)) {
    when.day = startOfDay(now, timeZone);
  }

  when.rest = rest
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
  return when;
}

/** The instant `minutes` after midnight on the day starting at `day`. */
export function atMinutes(day: number, minutes: number, timeZone: string): number {
  return atHour(day, 0, Math.floor(minutes / 60), timeZone) + (minutes % 60) * 60_000;
}

/** "2026-12-29T15:00" (or only the date) on the user's own clock. Null if it is no such time. */
export function parseLocalTime(text: string, timeZone: string): number | null {
  const match = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?)?$/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map((part) => Number(part ?? 0));
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return zonedTime(year, month, day, hour, timeZone) + minute * 60_000;
}
