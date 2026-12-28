import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { owned } from "./lib/authz";
import { parseRecipients } from "./lib/email";
import { DAY } from "./lib/time";
import type { CalendarEvent, Draft, FollowUp, MailThread } from "./lib/types";

/**
 * The agent's view of one user's data. Internal only: every function takes the
 * user id that the calling action read from the session, and every read goes
 * through an index that starts with it.
 */

const HOUR = 60 * 60 * 1000;

/** Search results carry a preview; reading one thread returns it in full. */
function mapMail(doc: Doc<"mailThreads">, full = false): MailThread {
  return {
    id: doc._id,
    from: doc.from,
    fromEmail: doc.fromEmail,
    subject: doc.subject,
    snippet: doc.snippet,
    unread: doc.unread,
    needsAttention: doc.needsAttention,
    labels: doc.labels,
    receivedAt: doc.receivedAt,
    messages: full
      ? doc.messages
      : doc.messages.slice(-2).map((m) => ({ ...m, body: m.body.slice(0, 1_000) })),
  };
}

function mapDraft(doc: Doc<"drafts">): Draft {
  return {
    id: doc._id,
    threadId: doc.mailThreadId,
    to: doc.to,
    subject: doc.subject,
    body: doc.body,
    // The agent only needs to know whether it may still be sent.
    status: doc.status === "draft" ? "draft" : "sent",
    createdAt: doc.createdAt,
  };
}

function mapEvent(doc: Doc<"calendarEvents">): CalendarEvent {
  return {
    id: doc._id,
    title: doc.title,
    start: doc.start,
    end: doc.end,
    allDay: doc.allDay,
    location: doc.location,
    attendees: doc.attendees,
    description: doc.description,
    agenda: doc.agenda,
  };
}

function mapTask(doc: Doc<"tasks">): FollowUp {
  return {
    id: doc._id,
    title: doc.title,
    status: doc.status,
    dueAt: doc.dueAt,
    source: doc.source,
  };
}

export const searchMail = internalQuery({
  args: {
    userId: v.id("users"),
    query: v.optional(v.string()),
    needsAttention: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { userId, query, needsAttention, limit }) => {
    const needle = query?.trim().toLowerCase();
    const docs = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);
    return docs
      .filter((doc) => !needsAttention || doc.needsAttention)
      .filter(
        (doc) =>
          !needle ||
          [doc.from, doc.fromEmail, doc.subject, doc.snippet, ...doc.messages.map((m) => m.body)]
            .join(" ")
            .toLowerCase()
            .includes(needle),
      )
      .slice(0, Math.min(Math.max(limit ?? 5, 1), 20))
      .map((doc) => mapMail(doc));
  },
});

export const getMailThread = internalQuery({
  args: { userId: v.id("users"), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const threadId = ctx.db.normalizeId("mailThreads", id);
    const doc = threadId ? await ctx.db.get(threadId) : null;
    return doc?.userId === userId ? mapMail(doc, true) : null;
  },
});

export const createDraft = internalMutation({
  args: {
    userId: v.id("users"),
    threadId: v.string(),
    subject: v.string(),
    body: v.string(),
    runId: v.optional(v.id("agentRuns")),
  },
  handler: async (ctx, { userId, threadId, subject, body, runId }) => {
    const id = ctx.db.normalizeId("mailThreads", threadId);
    const thread = owned(id ? await ctx.db.get(id) : null, userId, "Email thread");
    const now = Date.now();
    const draftId = await ctx.db.insert("drafts", {
      userId,
      mailThreadId: thread._id,
      to: thread.replyTo,
      subject: subject.slice(0, 300),
      body: body.slice(0, 8000),
      status: "draft",
      createdAt: now,
      updatedAt: now,
      runId,
    });
    return mapDraft((await ctx.db.get(draftId))!);
  },
});

/** A new email that is not an answer to anything. */
export const composeEmail = internalMutation({
  args: {
    userId: v.id("users"),
    to: v.string(),
    subject: v.string(),
    body: v.string(),
    runId: v.optional(v.id("agentRuns")),
  },
  handler: async (ctx, { userId, to, subject, body, runId }) => {
    const recipients = parseRecipients(to);
    if (!recipients.ok) throw new ConvexError(recipients.error);
    const now = Date.now();
    const draftId = await ctx.db.insert("drafts", {
      userId,
      to: recipients.list.join(", "),
      subject: subject.replace(/\s+/g, " ").trim().slice(0, 300),
      body: body.slice(0, 8000),
      status: "draft",
      createdAt: now,
      updatedAt: now,
      runId,
    });
    return mapDraft((await ctx.db.get(draftId))!);
  },
});

export const getDraft = internalQuery({
  args: { userId: v.id("users"), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    // normalizeId returns null for an id from another table instead of throwing.
    const draftId = ctx.db.normalizeId("drafts", id);
    const doc = draftId ? await ctx.db.get(draftId) : null;
    return doc?.userId === userId ? mapDraft(doc) : null;
  },
});

/**
 * The draft a send should act on. Models routinely pass the *thread* id they were
 * shown instead of the draft id returned by email.draftReply. When the id decodes
 * as a thread, use that thread's newest unsent draft. Anything else is `null`.
 */
export const resolveDraft = internalQuery({
  args: { userId: v.id("users"), draftId: v.string() },
  handler: async (ctx, { userId, draftId }) => {
    const direct = ctx.db.normalizeId("drafts", draftId);
    if (direct) {
      const doc = await ctx.db.get(direct);
      return doc?.userId === userId ? mapDraft(doc) : null;
    }
    const threadId = ctx.db.normalizeId("mailThreads", draftId);
    if (!threadId) return null;
    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_mail_thread", (q) => q.eq("mailThreadId", threadId))
      .order("desc")
      .take(20);
    const doc = drafts.find((item) => item.userId === userId && item.status === "draft");
    return doc ? mapDraft(doc) : null;
  },
});

export const listEvents = internalQuery({
  args: { userId: v.id("users"), days: v.number(), now: v.number() },
  handler: async (ctx, { userId, days, now }) => {
    const docs = await ctx.db
      .query("calendarEvents")
      // A day back, so an event that is still running is included.
      .withIndex("by_user", (q) =>
        q.eq("userId", userId).gte("start", now - DAY).lt("start", now + days * DAY),
      )
      .take(200);
    return docs.filter((doc) => doc.end > now).map(mapEvent);
  },
});

export const getEvent = internalQuery({
  args: { userId: v.id("users"), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const eventId = ctx.db.normalizeId("calendarEvents", id);
    const doc = eventId ? await ctx.db.get(eventId) : null;
    return doc?.userId === userId ? mapEvent(doc) : null;
  },
});

export const createFollowUp = internalMutation({
  args: {
    userId: v.id("users"),
    title: v.string(),
    dueAt: v.optional(v.number()),
    source: v.optional(v.string()),
  },
  handler: async (ctx, { userId, title, dueAt, source }) => {
    const clean = title.trim().slice(0, 200);
    if (!clean) throw new ConvexError("A follow-up needs a title.");
    const id = await ctx.db.insert("tasks", {
      userId,
      title: clean,
      status: "open",
      dueAt,
      source,
      createdAt: Date.now(),
    });
    return mapTask((await ctx.db.get(id))!);
  },
});

export const listFollowUps = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const docs = await ctx.db
      .query("tasks")
      .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "open"))
      .order("desc")
      .take(50);
    return docs.map(mapTask);
  },
});

export const getAgentContext = internalQuery({
  args: {
    userId: v.id("users"),
    threadId: v.id("threads"),
    runId: v.optional(v.id("agentRuns")),
  },
  handler: async (ctx, { userId, threadId, runId }) => {
    const now = Date.now();
    owned(await ctx.db.get(threadId), userId, "Conversation");
    const mailDocs = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(40);
    const draftDocs = await ctx.db
      .query("drafts")
      .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "draft"))
      .order("desc")
      .take(3);
    const eventDocs = await ctx.db
      .query("calendarEvents")
      .withIndex("by_user", (q) => q.eq("userId", userId).gte("start", now - HOUR))
      .take(20);
    const taskDocs = await ctx.db
      .query("tasks")
      .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "open"))
      .order("desc")
      .take(20);
    const messageDocs = await ctx.db
      .query("messages")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(10);

    // Tool results from the most recent finished run in this conversation, so a
    // follow-up like "and the second one?" has something to resolve against.
    const threadRuns = await ctx.db
      .query("agentRuns")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(4);
    const previousRun = threadRuns.find(
      (item) =>
        item._id !== runId && (item.status === "completed" || item.status === "failed"),
    );
    const priorExecutions = previousRun
      ? await ctx.db
          .query("executions")
          .withIndex("by_run", (q) => q.eq("runId", previousRun._id))
          .order("asc")
          .take(8)
      : [];

    return {
      now,
      mail: mailDocs.map((doc) => mapMail(doc)),
      drafts: draftDocs.map(mapDraft),
      // "The next meeting" is never an all-day note.
      events: eventDocs.filter((doc) => !doc.allDay && doc.end > now).slice(0, 8).map(mapEvent),
      tasks: taskDocs.map(mapTask),
      recentMessages: messageDocs
        .reverse()
        .map((m) => ({ role: m.role, content: m.content })),
      priorObservations: priorExecutions
        .filter((execution) => execution.status === "succeeded")
        .map((execution) => ({
          stepIndex: execution.stepIndex,
          tool: execution.tool,
          args: execution.args,
          ok: true as const,
          summary: execution.summary ?? "",
          data: execution.result,
        })),
    };
  },
});
