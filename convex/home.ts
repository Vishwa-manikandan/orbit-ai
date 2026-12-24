import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireUserId } from "./lib/authz";
import { DAY, atHour, startOfDay, startOfWeek } from "./lib/time";

const AGENTS = ["email", "calendar", "tasks"] as const;

/**
 * Everything the home screen shows, in one subscription. `now` comes from the
 * client, rounded to the minute, so the result can be cached and still moves on.
 */
export const overview = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    const timeZone = user?.timeZone ?? "UTC";
    const dayStart = startOfDay(now, timeZone);
    const dayEnd = atHour(now, 1, 0, timeZone);
    const weekStart = startOfWeek(now, timeZone);

    const [connection, open, done, mail, pending, events, executions] = await Promise.all([
      ctx.db
        .query("connections")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .first(),
      ctx.db
        .query("tasks")
        .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "open"))
        .order("desc")
        .take(200),
      ctx.db
        .query("tasks")
        .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "done"))
        .order("desc")
        .take(200),
      ctx.db
        .query("mailThreads")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .order("desc")
        .take(100),
      ctx.db
        .query("approvals")
        .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "pending"))
        .order("asc")
        .take(20),
      ctx.db
        .query("calendarEvents")
        .withIndex("by_user", (q) =>
          q.eq("userId", userId).gte("start", dayStart - DAY).lt("start", dayEnd),
        )
        .take(100),
      ctx.db
        .query("executions")
        .withIndex("by_user", (q) => q.eq("userId", userId).gte("createdAt", dayStart))
        .order("desc")
        .take(200),
    ]);

    const byDue = [...open].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
    const doneToday = done.filter((task) => (task.completedAt ?? 0) >= dayStart);
    const waiting = mail.filter((thread) => thread.needsAttention);
    const today = events.filter((event) => event.end > dayStart && !event.allDay);

    return {
      name: user?.name ?? "",
      timeZone,
      dayStart,
      google: connection ? { status: connection.status, email: connection.email } : null,
      approvals: {
        count: pending.length,
        items: pending.slice(0, 2).map((item) => ({
          id: item._id,
          runId: item.runId,
          title: item.title,
          detail: item.detail,
          tool: item.tool,
          requestedAt: item.requestedAt,
        })),
      },
      tasks: {
        open: open.length,
        overdue: open.filter((task) => task.dueAt !== undefined && task.dueAt < now).length,
        doneThisWeek: done.filter((task) => (task.completedAt ?? 0) >= weekStart).length,
        doneToday: doneToday.length,
        items: [
          ...byDue.slice(0, 4),
          ...doneToday.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
        ]
          .slice(0, 4)
          .map((task) => ({
            id: task._id,
            title: task.title,
            status: task.status,
            dueAt: task.dueAt ?? null,
            completedAt: task.completedAt ?? null,
            source: task.source ?? null,
          })),
      },
      inbox: {
        total: mail.length,
        waiting: waiting.length,
        unread: mail.filter((thread) => thread.unread).length,
        next: waiting[0]
          ? { id: waiting[0]._id, from: waiting[0].from, subject: waiting[0].subject }
          : null,
      },
      events: today.map((event) => ({
        id: event._id,
        title: event.title,
        start: event.start,
        end: event.end,
        location: event.location,
        attendees: event.attendees.map((person) => person.name).slice(0, 5),
      })),
      agents: AGENTS.map((key) => {
        const own = executions.filter((item) => item.tool.startsWith(`${key}.`));
        return {
          key,
          working: own.some((item) => item.status === "running"),
          stepsToday: own.length,
          lastTool: own[0]?.tool ?? null,
        };
      }),
    };
  },
});
