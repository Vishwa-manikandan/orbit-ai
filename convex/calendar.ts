import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";
import { DAY } from "./lib/time";

const MAX_RANGE = 45 * DAY;

export const range = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    const userId = await requireUserId(ctx);
    if (!(to > from) || to - from > MAX_RANGE) throw new ConvexError("Choose a shorter range.");
    const docs = await ctx.db
      .query("calendarEvents")
      .withIndex("by_user", (q) =>
        q.eq("userId", userId).gte("start", from - DAY).lt("start", to),
      )
      .take(500);
    return docs.filter((doc) => doc.end > from);
  },
});

const fields = {
  title: v.string(),
  start: v.number(),
  end: v.number(),
  location: v.optional(v.string()),
  description: v.optional(v.string()),
};

function clean(input: {
  title: string;
  start: number;
  end: number;
  location?: string;
  description?: string;
}) {
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!title) throw new ConvexError("Give the event a title.");
  if (!Number.isFinite(input.start) || !Number.isFinite(input.end)) {
    throw new ConvexError("Choose a start and an end time.");
  }
  if (input.end <= input.start) throw new ConvexError("The event has to end after it starts.");
  if (input.end - input.start > 7 * DAY) {
    throw new ConvexError("An event can last up to seven days.");
  }
  return {
    title,
    start: input.start,
    end: input.end,
    location: (input.location ?? "").trim().slice(0, 300),
    description: (input.description ?? "").trim().slice(0, 2_000),
  };
}

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    return ctx.db.insert("calendarEvents", {
      userId,
      source: "orbit",
      allDay: false,
      attendees: [],
      ...clean(args),
    });
  },
});

/** Only events made in Orbit can go; Google's are read-only here. */
export const remove = mutation({
  args: { eventId: v.id("calendarEvents") },
  handler: async (ctx, { eventId }) => {
    const event = owned(await ctx.db.get(eventId), await requireUserId(ctx), "Event");
    if (event.source !== "orbit") {
      throw new ConvexError("This event comes from Google Calendar. Change it there.");
    }
    await ctx.db.delete(eventId);
  },
});
