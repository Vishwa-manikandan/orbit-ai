import { describe, expect, it } from "vitest";
import { nextPath } from "@/components/auth-gate";
import { brief, greeting, type Overview } from "@/lib/brief";
import { dueState, formatLength, fromDateInput, inlineDay, toDateInput } from "@/lib/format";
import { lanes } from "@/lib/schedule";

const NOW = Date.UTC(2026, 11, 24, 9);
const HOUR = 3_600_000;

function overview(patch: {
  approvals?: number;
  waiting?: number;
  overdue?: number;
  open?: number;
  events?: [number, number][];
  google?: boolean;
}): Overview {
  return {
    google: patch.google === false ? null : { status: "active", email: "a@b.test" },
    approvals: { count: patch.approvals ?? 0, items: [] },
    inbox: { waiting: patch.waiting ?? 0 },
    tasks: { overdue: patch.overdue ?? 0, open: patch.open ?? 0 },
    events: (patch.events ?? []).map(([start, end]) => ({ start, end })),
  } as unknown as Overview;
}

describe("the brief", () => {
  it.each([
    [{ waiting: 1 }, "One email needs you today."],
    [{ approvals: 1, waiting: 2 }, "One approval and two emails need you today."],
    [
      { approvals: 2, waiting: 12, overdue: 1 },
      "Two approvals, 12 emails and one overdue follow-up need you today.",
    ],
    [{ open: 3 }, "Nothing is late, and three follow-ups are open."],
    [{}, "You're all caught up."],
    [{ google: false }, "Connect Gmail and Calendar, and I'll tell you what needs you each day."],
  ])("says what is true for %j", (patch, expected) => {
    expect(brief(overview(patch), NOW)).toBe(expected);
  });

  it("counts only the meetings that are left", () => {
    const events: [number, number][] = [
      [NOW - 2 * HOUR, NOW - HOUR],
      [NOW + HOUR, NOW + 2 * HOUR],
    ];
    expect(brief(overview({ events }), NOW)).toBe(
      "You're all caught up. You have one meeting left today.",
    );
    expect(brief(overview({ events: events.slice(0, 1) }), NOW)).toMatch(/done for today/);
  });

  it("greets by the hour", () => {
    expect([3, 9, 14, 21].map(greeting)).toEqual([
      "Good evening",
      "Good morning",
      "Good afternoon",
      "Good evening",
    ]);
  });
});

describe("dates on screen", () => {
  const zone = "Asia/Kolkata";

  it("reads a date input in the user's zone and shows it back unchanged", () => {
    const ts = fromDateInput("2026-12-25", "18:30", zone);
    expect(ts).toBe(Date.UTC(2026, 11, 25, 13));
    expect(toDateInput(ts, zone)).toBe("2026-12-25");
  });

  it("names the day on the user's calendar", () => {
    // 20:00 UTC is already tomorrow in Kolkata.
    expect(inlineDay(Date.UTC(2026, 11, 24, 20), NOW, zone)).toBe("tomorrow");
    expect(dueState(Date.UTC(2026, 11, 24, 20), NOW, zone)).toBe("upcoming");
    expect(dueState(NOW + HOUR, NOW, zone)).toBe("today");
    expect(dueState(NOW - 1, NOW, zone)).toBe("overdue");
  });

  it("writes lengths", () => {
    expect([45, 60, 105].map((m) => formatLength(m * 60_000))).toEqual(["45 min", "1 h", "1 h 45 min"]);
  });
});

describe("schedule rows", () => {
  it("never puts overlapping events on the same row", () => {
    const placed = lanes([
      { id: "a", start: 0, end: 10 },
      { id: "b", start: 5, end: 15 },
      { id: "c", start: 10, end: 20 },
    ]);
    expect(placed.map(({ event, lane }) => [event.id, lane])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 0],
    ]);
  });
});

describe("where sign-in goes next", () => {
  it("stays on this site", () => {
    expect(nextPath("?next=%2Finbox")).toBe("/inbox");
    for (const bad of ["//evil.test", "https://evil.test", "/\\evil.test", "javascript:alert(1)"]) {
      expect(nextPath(`?next=${encodeURIComponent(bad)}`)).toBe("/home");
    }
  });
});
