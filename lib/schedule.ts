type Timed = { start: number; end: number };

/**
 * Puts overlapping events on separate rows, so none hides another. Events are
 * placed in start order on the first row that is free.
 */
export function lanes<T extends Timed>(events: T[], minGap = 0): { event: T; lane: number }[] {
  const ends: number[] = [];
  return [...events]
    .sort((a, b) => a.start - b.start)
    .map((event) => {
      const free = ends.findIndex((end) => end <= event.start);
      const lane = free === -1 ? ends.length : free;
      ends[lane] = Math.max(event.end, event.start + minGap);
      return { event, lane };
    });
}
