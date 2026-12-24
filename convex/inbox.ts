import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { owned, requireUserId } from "./lib/authz";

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
    return {
      id: doc._id,
      from: doc.from,
      fromEmail: doc.fromEmail,
      subject: doc.subject,
      needsAttention: doc.needsAttention,
      messages: doc.messages,
      drafts: drafts
        .filter((draft) => draft.status !== "sent")
        .map((draft) => ({
          id: draft._id,
          to: draft.to,
          subject: draft.subject,
          body: draft.body,
          status: draft.status,
          updatedAt: draft.updatedAt,
        })),
    };
  },
});

/** You approve exact words, so a draft is locked while a send is waiting. */
async function assertNotAwaitingApproval(
  ctx: QueryCtx,
  userId: Id<"users">,
  draftId: Id<"drafts">,
) {
  const pending = await ctx.db
    .query("approvals")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "pending"))
    .collect();
  const ids = new Set<string>([draftId]);
  const draft = await ctx.db.get(draftId);
  // An approval may name the email thread instead of the draft.
  if (draft) ids.add(draft.mailThreadId);
  if (pending.some((item) => ids.has((item.args as { draftId?: string })?.draftId ?? ""))) {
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

/** Checked and recorded before a reply that you send yourself. */
export const authorizeSend = internalMutation({
  args: { userId: v.id("users"), draftId: v.id("drafts") },
  handler: async (ctx, { userId, draftId }) => {
    const draft = owned(await ctx.db.get(draftId), userId, "Draft");
    await assertNotAwaitingApproval(ctx, userId, draftId);
    if (!draft.body.trim()) throw new ConvexError("Write something before sending.");
    const thread = await ctx.db.get(draft.mailThreadId);
    await ctx.db.insert("auditEvents", {
      userId,
      actor: "user",
      action: "email.send_requested",
      subject: `Reply to ${thread?.from ?? "an email"}`,
      subjectId: draftId,
      detail: "Send pressed in the inbox.",
      createdAt: Date.now(),
    });
  },
});

export const saveDraft = mutation({
  args: { draftId: v.id("drafts"), subject: v.string(), body: v.string() },
  handler: async (ctx, { draftId, subject, body }) => {
    const userId = await requireUserId(ctx);
    const draft = owned(await ctx.db.get(draftId), userId, "Draft");
    if (draft.status !== "draft") throw new ConvexError("This draft can't be changed any more.");
    await assertNotAwaitingApproval(ctx, userId, draftId);
    if (!body.trim()) throw new ConvexError("Write something before saving.");
    if (body.length > 8_000) throw new ConvexError("Keep the reply under 8,000 characters.");
    await ctx.db.patch(draftId, {
      subject: subject.replace(/\s+/g, " ").trim().slice(0, 300) || draft.subject,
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
    await assertNotAwaitingApproval(ctx, userId, draftId);
    await ctx.db.delete(draftId);
  },
});
