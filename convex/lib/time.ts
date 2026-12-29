const DAY = 24 * 60 * 60 * 1000;

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Offset of a zone from UTC at an instant, in milliseconds. */
function offsetAt(ts: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(new Date(ts))
      .map((part) => [part.type, Number(part.value)]),
  );
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** The date on the user's calendar. Sunday is weekday 0. */
export function localParts(ts: number, timeZone: string) {
  const local = new Date(ts + offsetAt(ts, timeZone));
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    weekday: local.getUTCDay(),
  };
}

/** The instant a wall-clock time happens in a zone. Correct across DST changes. */
export function zonedTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  timeZone: string,
): number {
  const wall = Date.UTC(year, month - 1, day, hour);
  const first = wall - offsetAt(wall, timeZone);
  return wall - offsetAt(first, timeZone);
}

/** `hour` o'clock on the user's calendar day, `addDays` from the one holding `ts`. */
export function atHour(ts: number, addDays: number, hour: number, timeZone: string): number {
  const local = new Date(ts + offsetAt(ts, timeZone));
  // Date.UTC normalises an overflowing day, so month and year ends work.
  const target = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + addDays),
  );
  return zonedTime(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    hour,
    timeZone,
  );
}

export function startOfDay(ts: number, timeZone: string): number {
  return atHour(ts, 0, 0, timeZone);
}

/** Monday 00:00 of the week holding `ts`, on the user's calendar. */
export function startOfWeek(ts: number, timeZone: string): number {
  const local = new Date(ts + offsetAt(ts, timeZone));
  return atHour(ts, -((local.getUTCDay() + 6) % 7), 0, timeZone);
}

export { DAY };
