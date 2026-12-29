import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";
import { parseRecipients } from "./lib/email";

function viewDraft(draft: Doc<"drafts">, waiting: Set<string>) {
  return {
    id: draft._id,
    threadId: draft.mailThreadId ?? null,
    to: draft.to,
    subject: draft.subject,
    body: draft.body,
    status: draft.status,
    /** Orbit asked to send exactly this, so it can't change until that is decided. */
    locked: isLocked(draft, waiting),
    updatedAt: draft.updatedAt,
  };
}

/** Everything written but not sent, newest first. */
export const drafts = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const groups = await Promise.all(
      (["draft", "sending", "uncertain"] as const).map((status) =>
        ctx.db
          .query("drafts")
          .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", status))
          .order("desc")
          .take(50),
      ),
    );
    const waiting = await awaitingApproval(ctx, userId);
    return groups
      .flat()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((draft) => viewDraft(draft, waiting));
  },
});

export const list = query({
  args: { waitingOnly: v.optional(v.boolean()) },
  handler: async (ctx, { waitingOnly }) => {
    const userId = await requireUserId(ctx);
    const docs = await ctx.db
      .query("mailThreads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);
    return docs
      .filter((doc) => !waitingOnly || doc.needsAttention)
      .map((doc) => ({
        id: doc._id,
        from: doc.from,
        subject: doc.subject,
        snippet: doc.snippet,
        unread: doc.unread,
        needsAttention: doc.needsAttention,
        hasAttachments: doc.messages.some((message) => message.attachments?.length),
        receivedAt: doc.receivedAt,
      }));
  },
});

export const get = query({
  args: { threadId: v.id("mailThreads") },
  handler: async (ctx, { threadId }) => {
    const userId = await requireUserId(ctx);
    const doc = await ctx.db.get(threadId);
    if (!doc || doc.userId !== userId) return null;
    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_mail_thread", (q) => q.eq("mailThreadId", threadId))
      .order("desc")
      .take(10);
    const waiting = await awaitingApproval(ctx, userId);
    return {
      id: doc._id,
      from: doc.from,
      fromEmail: doc.fromEmail,
      subject: doc.subject,
      needsAttention: doc.needsAttention,
      gmailId: doc.externalId,
      messages: doc.messages,
      drafts: drafts
        .filter((draft) => draft.status !== "sent")
        .map((draft) => viewDraft(draft, waiting)),
    };
  },
});

/** You approve exact words, so a draft is locked while a send is waiting. */
/** The drafts, or the email threads they answer, that a waiting approval names. */
async function awaitingApproval(ctx: QueryCtx, userId: Id<"users">): Promise<Set<string>> {
  const pending = await ctx.db
    .query("approvals")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "pending"))
    .collect();
  return new Set(
    pending.flatMap((item) => (item.args as { draftId?: string } | null)?.draftId ?? []),
  );
}

const isLocked = (draft: Doc<"drafts">, waiting: Set<string>) =>
  waiting.has(draft._id) || (draft.mailThreadId !== undefined && waiting.has(draft.mailThreadId));

async function assertNotAwaitingApproval(ctx: QueryCtx, draft: Doc<"drafts">) {
  if (isLocked(draft, await awaitingApproval(ctx, draft.userId))) {
    throw new ConvexError("This draft is waiting for your approval. Decide that first.");
  }
}

/** An empty reply to write by hand. */
export const startReply = mutation({
  args: { threadId: v.id("mailThreads") },
  handler: async (ctx, { threadId }) => {
    const userId = await requireUserId(ctx);
    const thread = owned(await ctx.db.get(threadId), userId, "Email");
    const now = Date.now();
    return ctx.db.insert("drafts", {
      userId,
      mailThreadId: threadId,
      to: thread.replyTo,
      subject: /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`,
      body: "",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** Starts a new email. It is saved at once, so nothing typed is lost. */
export const compose = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    // An untouched one is reused, so pressing the button twice leaves no litter.
    const recent = await ctx.db
      .query("drafts")
      .withIndex("by_user_thread", (q) => q.eq("userId", userId).eq("mailThreadId", undefined))
      .order("desc")
      .take(20);
    const blank = recent.find(
      (item) => item.status === "draft" && !item.to && !item.subject && !item.body,
    );
    if (blank) return blank._id;
    const now = Date.now();
    return ctx.db.insert("drafts", {
      userId,
      to: "",
      subject: "",
      body: "",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** Marks an email as needing nothing from you, or takes that back. */
export const setWaiting = mutation({
  args: { threadId: v.id("mailThreads"), waiting: v.boolean() },
  handler: async (ctx, { threadId, waiting }) => {
    const mail = owned(await ctx.db.get(threadId), await requireUserId(ctx), "Email");
    await ctx.db.patch(threadId, {
      needsAttention: waiting,
      handledAt: waiting ? undefined : mail.receivedAt,
    });
  },
});

/** Checked and recorded before an email that you send yourself. */
export const authorizeSend = internalMutation({
  args: { userId: v.id("users"), draftId: v.id("drafts") },
  handler: async (ctx, { userId, draftId }) => {
    const draft = owned(await ctx.db.get(draftId), userId, "Draft");
    await assertNotAwaitingApproval(ctx, draft);
    if (!draft.body.trim()) throw new ConvexError("Write something before sending.");
    if (!draft.mailThreadId) {
      const recipients = parseRecipients(draft.to);
      if (!recipients.ok) throw new ConvexError(recipients.error);
      if (!draft.subject) throw new ConvexError("Add a subject before sending.");
    }
    const thread = draft.mailThreadId ? await ctx.db.get(draft.mailThreadId) : null;
    await ctx.db.insert("auditEvents", {
      userId,
      actor: "user",
      action: "email.send_requested",
      subject: thread ? `Reply to ${thread.from}` : `Email to ${draft.to}`,
      subjectId: draftId,
      detail: "Send pressed in the inbox.",
      createdAt: Date.now(),
    });
  },
});

export const saveDraft = mutation({
  args: {
    draftId: v.id("drafts"),
    /** Only a new email can change who it goes to. */
    to: v.optional(v.string()),
    subject: v.string(),
    body: v.string(),
  },
  handler: async (ctx, { draftId, to, subject, body }) => {
    const userId = await requireUserId(ctx);
    const draft = owned(await ctx.db.get(draftId), userId, "Draft");
    if (draft.status !== "draft") throw new ConvexError("This draft can't be changed any more.");
    await assertNotAwaitingApproval(ctx, draft);
    if (body.length > 8_000) throw new ConvexError("Keep the email under 8,000 characters.");
    const isNew = !draft.mailThreadId;
    let recipients = draft.to;
    if (isNew && to !== undefined) {
      const parsed = to.trim() ? parseRecipients(to) : { ok: true as const, list: [] };
      if (!parsed.ok) throw new ConvexError(parsed.error);
      recipients = parsed.list.join(", ");
    }
    await ctx.db.patch(draftId, {
      to: recipients,
      subject: subject.replace(/\s+/g, " ").trim().slice(0, 300) || (isNew ? "" : draft.subject),
      body,
      updatedAt: Date.now(),
    });
  },
});

export const discardDraft = mutation({
  args: { draftId: v.id("drafts") },
  handler: async (ctx, { draftId }) => {
    const userId = await requireUserId(ctx);
    const draft = owned(await ctx.db.get(draftId), userId, "Draft");
    if (draft.status === "sending") throw new ConvexError("This draft is being sent.");
    await assertNotAwaitingApproval(ctx, draft);
    await ctx.db.delete(draftId);
  },
});
