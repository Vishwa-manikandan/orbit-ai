import { describe, expect, it } from "vitest";
import { rulesPlanner } from "@/convex/lib/planner";
import { parseLocalTime, parseWhen } from "@/convex/lib/when";
import type { PlannerContext } from "@/convex/lib/types";

const ZONE = "Europe/Berlin";
// Monday 28 December 2026, 14:00 in Berlin.
const NOW = Date.UTC(2026, 11, 28, 13);
const at = (iso: string) => Date.parse(iso);

const context = (prompt: string): PlannerContext => ({
  now: NOW,
  timeZone: ZONE,
  prompt,
  recentMessages: [],
  mail: [],
  drafts: [],
  events: [],
  tasks: [],
});
const plan = (prompt: string) => rulesPlanner(context(prompt));

describe("reading a day and a time", () => {
  it.each([
    ["call tomorrow at 3pm", "2026-12-29T00:00+01:00", 15 * 60],
    ["call on Friday at 10:30", "2027-01-01T00:00+01:00", 10 * 60 + 30],
    ["call on January 5th at noon", "2027-01-05T00:00+01:00", 12 * 60],
    ["call on 5 January at 9 am", "2027-01-05T00:00+01:00", 9 * 60],
    ["call on 2027-03-01 at 14:00", "2027-03-01T00:00+01:00", 14 * 60],
    ["call the day after tomorrow at 3", "2026-12-30T00:00+01:00", 15 * 60],
    ["call next Monday at 12am", "2027-01-04T00:00+01:00", 0],
  ])("%s", (text, day, minutes) => {
    const when = parseWhen(text, NOW, ZONE);
    expect(when).toMatchObject({ day: at(day), minutes });
    expect(when.rest).toMatch(/^call( the)?$/);
  });

  it("leaves ordinary words and numbers alone", () => {
    const text = "Send 3 samples to the May office about version 2.10";
    expect(parseWhen(text, NOW, ZONE)).toEqual({ rest: text });
  });

  it("reads local times on the user's clock, and refuses impossible ones", () => {
    expect(parseLocalTime("2026-07-01T09:30", ZONE)).toBe(at("2026-07-01T09:30+02:00"));
    expect(parseLocalTime("2026-02-30T09:30", ZONE)).toBeNull();
    expect(parseLocalTime("next week", ZONE)).toBeNull();
  });
});

describe("requests without a language model", () => {
  it.each([
    ["Schedule lunch with Ana on Friday at 1pm for an hour", "Lunch with Ana", "2027-01-01T13:00", 60],
    ["Can you add an event called Studio day tomorrow at 9:00", "Studio day", "2026-12-29T09:00", 30],
    ["Book a call at 4pm", "Call", "2026-12-28T16:00", 30],
    ["Book a call at 9am", "Call", "2026-12-29T09:00", 30],
  ])("%s", (prompt, title, start, durationMinutes) => {
    expect(plan(prompt).steps).toMatchObject([
      { tool: "calendar.createEvent", args: { title, start, durationMinutes } },
    ]);
  });

  it("asks for the time instead of guessing one", () => {
    const result = plan("Schedule a meeting with Ana tomorrow");
    expect(result.steps).toEqual([]);
    expect(result.answer).toMatch(/When should “Meeting with Ana” start\?/);
  });

  it("keeps the time of a reminder", () => {
    expect(plan("Remind me to call the printer tomorrow at 10").steps[0]).toMatchObject({
      tool: "tasks.createFollowUp",
      args: { title: "Call the printer", due: "2026-12-29T10:00" },
    });
  });

  it("asks what a new email should say", () => {
    const result = plan("Email ana@x.test");
    expect(result.steps).toEqual([]);
    expect(result.answer).toMatch(/What should the email to ana@x\.test say\?/);
  });

  it.each([
    "Summarize the email from ana@x.test",
    "Draft a reply to ana@x.test saying yes",
    "Create a draft reply to Ana about the meeting",
  ])("does not start a new email or event for: %s", (prompt) => {
    const result = plan(prompt);
    const tools = result.steps.map((step) => step.tool);
    expect(tools).not.toContain("email.compose");
    expect(tools).not.toContain("calendar.createEvent");
    expect(result.answer ?? "").not.toMatch(/What should the email|start\?/);
  });

  it("does not take a question about the calendar for a new event", () => {
    expect(plan("What meetings do I have tomorrow?").steps[0]?.tool).not.toBe(
      "calendar.createEvent",
    );
  });
});
