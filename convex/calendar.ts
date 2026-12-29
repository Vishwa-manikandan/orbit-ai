import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";
import { parseRecipients } from "./lib/email";
import { toEventRecord, toGoogleEvent, type GoogleEvent } from "./lib/google/calendar";
import { GoogleError, googleFetch } from "./lib/google/client";
import { googleMessage, openSession } from "./lib/google/session";
import { DAY } from "./lib/time";
import { calendarEventFields } from "./schema";

const MAX_RANGE = 45 * DAY;

export const range = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    const userId = await requireUserId(ctx);
    if (!(to > from) || to - from > MAX_RANGE) throw new ConvexError("Choose a shorter range.");
    const docs = await ctx.db
      .query("calendarEvents")
      .withIndex("by_user", (q) =>
        q.eq("userId", userId).gte("start", from - 7 * DAY).lt("start", to),
      )
      .take(500);
    return docs.filter((doc) => doc.end > from);
  },
});

const fields = {
  title: v.string(),
  start: v.number(),
  end: v.number(),
  allDay: v.boolean(),
  location: v.string(),
  /** Left out: keep whoever is invited. */
  guests: v.optional(v.array(v.string())),
};

type Input = {
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
  guests?: string[];
};

function clean(input: Input): Input {
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!title) throw new ConvexError("Give the event a title.");
  if (!Number.isFinite(input.start) || !Number.isFinite(input.end)) {
    throw new ConvexError("Choose a start and an end time.");
  }
  if (input.end <= input.start) throw new ConvexError("The event has to end after it starts.");
  if (input.end - input.start > 7 * DAY) {
    throw new ConvexError("An event can last up to seven days.");
  }
  let guests = input.guests;
  if (guests?.length) {
    const parsed = parseRecipients(guests.join(","));
    if (!parsed.ok) throw new ConvexError(parsed.error);
    guests = parsed.list;
  }
  return { ...input, title, location: input.location.trim().slice(0, 300), guests };
}

export const loadForWrite = internalQuery({
  args: { userId: v.id("users"), eventId: v.optional(v.id("calendarEvents")) },
  handler: async (ctx, { userId, eventId }) => {
    const user = await ctx.db.get(userId);
    const connection = await ctx.db
      .query("connections")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const event = eventId ? owned(await ctx.db.get(eventId), userId, "Event") : null;
    if (event?.source === "google" && !event.editable) {
      throw new ConvexError("Someone else runs this event, so it can only be changed in Google Calendar.");
    }
    return { timeZone: user?.timeZone ?? "UTC", connected: connection !== null, event };
  },
});

export const store = internalMutation({
  args: {
    userId: v.id("users"),
    eventId: v.optional(v.id("calendarEvents")),
    google: v.optional(v.object(calendarEventFields)),
    own: v.optional(v.object(fields)),
  },
  handler: async (ctx, { userId, eventId, google, own }) => {
    const user = await ctx.db.get(userId);
    if (!user || user.deletedAt) throw new ConvexError("Event not found.");
    const value = google
      ? { userId, source: "google" as const, ...google }
      : {
          userId,
          source: "orbit" as const,
          title: own!.title,
          start: own!.start,
          end: own!.end,
          allDay: own!.allDay,
          location: own!.location,
          attendees: [],
          description: "",
        };
    // A sync that ran meanwhile may have stored the same Google event already.
    const existing = google
      ? await ctx.db
          .query("calendarEvents")
          .withIndex("by_external", (q) =>
            q.eq("userId", userId).eq("externalId", google.externalId),
          )
          .first()
      : eventId
        ? await ctx.db.get(eventId)
        : null;
    if (existing) {
      await ctx.db.replace(existing._id, value);
      return existing._id;
    }
    return ctx.db.insert("calendarEvents", value);
  },
});

export const erase = internalMutation({
  args: { eventId: v.id("calendarEvents") },
  handler: async (ctx, { eventId }) => {
    if (await ctx.db.get(eventId)) await ctx.db.delete(eventId);
  },
});

function explain(error: unknown): ConvexError<string> {
  if (error instanceof ConvexError) return error;
  // A 4xx is a definite "no". A timeout or 5xx might have gone through.
  const refused = error instanceof GoogleError && error.status >= 400 && error.status < 500;
  return new ConvexError(
    refused
      ? googleMessage(error)
      : "Google didn't confirm the change. Check Google Calendar before trying again.",
  );
}

type Written = { id: Id<"calendarEvents">; title: string; start: number; end: number; inGoogle: boolean };

/** Adds or changes an event: in Google Calendar when connected, otherwise in Orbit. */
export const write = internalAction({
  args: { userId: v.id("users"), eventId: v.optional(v.id("calendarEvents")), ...fields },
  handler: async (ctx, { userId, eventId, ...input }): Promise<Written> => {
    const own = clean(input);
    const { timeZone, connected, event }: {
      timeZone: string;
      connected: boolean;
      event: Doc<"calendarEvents"> | null;
    } = await ctx.runQuery(internal.calendar.loadForWrite, { userId, eventId });

    const inGoogle = event ? event.source === "google" : connected;
    if (!inGoogle) {
      if (own.guests?.length) throw new ConvexError("Connect Google in Settings to invite people.");
      const id: Id<"calendarEvents"> = await ctx.runMutation(internal.calendar.store, {
        userId,
        eventId,
        own,
      });
      return { id, title: own.title, start: own.start, end: own.end, inGoogle };
    }

    const { google, token } = await openSession(ctx, userId);
    const base = `${google.endpoints.calendar}/calendars/primary/events`;
    const url = event ? `${base}/${encodeURIComponent(event.externalId!)}` : base;
    try {
      const current =
        event && own.guests ? await googleFetch<GoogleEvent>(token, url) : undefined;
      const saved = await googleFetch<GoogleEvent>(
        token,
        // Google emails the guests itself, about new events and changes alike.
        `${url}?sendUpdates=all`,
        {
          method: event ? "PATCH" : "POST",
          body: toGoogleEvent(own, timeZone, current?.attendees),
        },
      );
      const record = toEventRecord(saved, timeZone);
      if (!record) throw new ConvexError("Google Calendar didn't keep the event.");
      const id: Id<"calendarEvents"> = await ctx.runMutation(internal.calendar.store, {
        userId,
        eventId,
        google: record,
      });
      return { id, title: own.title, start: own.start, end: own.end, inGoogle };
    } catch (error) {
      throw explain(error);
    }
  },
});

export const save = action({
  args: { eventId: v.optional(v.id("calendarEvents")), ...fields },
  returns: v.id("calendarEvents"),
  handler: async (ctx, args): Promise<Id<"calendarEvents">> => {
    const userId = await requireUserId(ctx);
    const saved: Written = await ctx.runAction(internal.calendar.write, { ...args, userId });
    return saved.id;
  },
});

export const remove = action({
  args: { eventId: v.id("calendarEvents") },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const userId = await requireUserId(ctx);
    const { event }: { event: Doc<"calendarEvents"> | null } = await ctx.runQuery(
      internal.calendar.loadForWrite,
      { userId, eventId },
    );
    if (event?.source === "google") {
      const { google, token } = await openSession(ctx, userId);
      try {
        await googleFetch(
          token,
          `${google.endpoints.calendar}/calendars/primary/events/${encodeURIComponent(event.externalId!)}?sendUpdates=all`,
          { method: "DELETE" },
        );
      } catch (error) {
        // Already gone in Google is what was asked for.
        const gone = error instanceof GoogleError && [404, 410].includes(error.status);
        if (!gone) throw explain(error);
      }
    }
    await ctx.runMutation(internal.calendar.erase, { eventId });
    return null;
  },
});
