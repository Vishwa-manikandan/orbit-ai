import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const runStatus = v.union(
  v.literal("running"),
  v.literal("awaiting_approval"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("cancelled"),
);

const executionStatus = v.union(
  v.literal("running"),
  v.literal("succeeded"),
  v.literal("failed"),
  v.literal("awaiting_approval"),
  v.literal("rejected"),
);

const approvalStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
);

export const planStep = v.object({
  tool: v.string(),
  args: v.any(),
  rationale: v.string(),
});

export const mailMessage = v.object({
  /** Gmail's id, needed to fetch an attachment. */
  id: v.optional(v.string()),
  from: v.string(),
  body: v.string(),
  sentAt: v.number(),
  attachments: v.optional(
    v.array(v.object({ partId: v.string(), name: v.string(), size: v.number() })),
  ),
});

/** What Orbit keeps of a Google Calendar event. */
export const calendarEventFields = {
  externalId: v.string(),
  title: v.string(),
  start: v.number(),
  end: v.number(),
  allDay: v.boolean(),
  location: v.string(),
  attendees: v.array(v.object({ name: v.string(), email: v.string() })),
  description: v.string(),
  /** Someone else's event that you were invited to can't be changed here. */
  editable: v.optional(v.boolean()),
  /** One day of a repeating event. */
  recurring: v.optional(v.boolean()),
  /** Opens the event in Google Calendar. */
  link: v.optional(v.string()),
};

export default defineSchema({
  users: defineTable({
    /** Unset until onboarding is finished. */
    name: v.optional(v.string()),
    timeZone: v.optional(v.string()),
    onboardedAt: v.optional(v.number()),
    /** Set when the account is being deleted. Nobody can use it from then on. */
    deletedAt: v.optional(v.number()),
  }),

  /** A connected Google account. Tokens are AES-GCM encrypted, bound to the user. */
  connections: defineTable({
    userId: v.id("users"),
    email: v.string(),
    refreshToken: v.string(),
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
    status: v.union(v.literal("active"), v.literal("needs_reconnect")),
    connectedAt: v.number(),
    /** Set while a sync holds the lock; a stale value expires. */
    syncStartedAt: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_status", ["status"]),

  /** One-time OAuth state. Only a hash is stored, and only its user can redeem it. */
  oauthStates: defineTable({
    userId: v.id("users"),
    stateHash: v.string(),
    codeVerifier: v.string(),
    expiresAt: v.number(),
  })
    .index("by_hash", ["stateHash"])
    .index("by_expiry", ["expiresAt"]),

  /** Account email kept locally when no mail provider is set. Never used in production. */
  devEmails: defineTable({
    to: v.string(),
    subject: v.string(),
    text: v.string(),
    createdAt: v.number(),
  }).index("by_to", ["to"]),

  threads: defineTable({
    title: v.string(),
    userId: v.id("users"),
    /** Set when the user archives the conversation; cleared when restored. */
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user", ["userId", "updatedAt"]),

  messages: defineTable({
    threadId: v.id("threads"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    runId: v.optional(v.id("agentRuns")),
    approvalId: v.optional(v.id("approvals")),
    /** Thumbs feedback on an assistant answer. */
    feedback: v.optional(v.union(v.literal("up"), v.literal("down"))),
    createdAt: v.number(),
  }).index("by_thread", ["threadId", "createdAt"]),

  agentRuns: defineTable({
    userId: v.id("users"),
    threadId: v.id("threads"),
    prompt: v.string(),
    status: runStatus,
    provider: v.string(),
    plan: v.array(planStep),
    nextStep: v.number(),
    summary: v.optional(v.string()),
    error: v.optional(v.string()),
    /** Short, human-readable progress line, reactive in the UI. */
    activity: v.optional(v.string()),
    /** Follow-up prompts (clarification options) offered with the answer. */
    suggestions: v.optional(v.array(v.string())),
    /** Structured failure code for the trace and the activity page. */
    errorCode: v.optional(v.string()),
    /** Planner turns used by this run. */
    turns: v.optional(v.number()),
    /** Set by cancelRun; the running action notices and stops. */
    cancelRequested: v.optional(v.boolean()),
    createdAt: v.number(),
    /** When an approval let the run continue, which can be days after it began. */
    resumedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
  })
    .index("by_thread", ["threadId", "createdAt"])
    .index("by_user", ["userId", "createdAt"])
    .index("by_status", ["status", "createdAt"]),

  executions: defineTable({
    userId: v.id("users"),
    runId: v.id("agentRuns"),
    stepIndex: v.number(),
    tool: v.string(),
    args: v.any(),
    status: executionStatus,
    requiresApproval: v.boolean(),
    result: v.optional(v.any()),
    summary: v.optional(v.string()),
    error: v.optional(v.string()),
    durationMs: v.optional(v.number()),
    attempts: v.optional(v.number()),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_run", ["runId", "stepIndex"])
    .index("by_user", ["userId", "createdAt"]),

  approvals: defineTable({
    userId: v.id("users"),
    runId: v.id("agentRuns"),
    executionId: v.id("executions"),
    tool: v.string(),
    args: v.any(),
    title: v.string(),
    detail: v.string(),
    status: approvalStatus,
    requestedAt: v.number(),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
  })
    .index("by_user_status", ["userId", "status", "requestedAt"])
    .index("by_run", ["runId"]),

  auditEvents: defineTable({
    userId: v.id("users"),
    actor: v.string(),
    action: v.string(),
    subject: v.string(),
    subjectId: v.optional(v.string()),
    detail: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_user", ["userId", "createdAt"]),

  /** Recent Gmail inbox threads, synced per user. */
  mailThreads: defineTable({
    userId: v.id("users"),
    externalId: v.string(),
    /** Gmail's change marker: an unchanged thread is not downloaded again. */
    historyId: v.string(),
    from: v.string(),
    fromEmail: v.string(),
    replyTo: v.string(),
    subject: v.string(),
    snippet: v.string(),
    unread: v.boolean(),
    needsAttention: v.boolean(),
    labels: v.array(v.string()),
    receivedAt: v.number(),
    /** You said this needs no answer. Newer mail makes it count again. */
    handledAt: v.optional(v.number()),
    lastMessageId: v.optional(v.string()),
    references: v.optional(v.string()),
    /** Oldest first. */
    messages: v.array(mailMessage),
  })
    .index("by_user", ["userId", "receivedAt"])
    .index("by_user_created", ["userId"])
    .index("by_external", ["userId", "externalId"]),

  drafts: defineTable({
    userId: v.id("users"),
    /** Unset for a new email that answers nothing. */
    mailThreadId: v.optional(v.id("mailThreads")),
    /**
     * Fixed when a reply is made, so new mail can't redirect an approved one.
     * A new email can hold several addresses, separated by ", ".
     */
    to: v.string(),
    subject: v.string(),
    body: v.string(),
    /**
     * `sending` is claimed before Gmail is called. `uncertain` means the call
     * was made but its outcome is unknown, so it is never retried by itself.
     */
    status: v.union(
      v.literal("draft"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("uncertain"),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    sentAt: v.optional(v.number()),
    sendingAt: v.optional(v.number()),
    runId: v.optional(v.id("agentRuns")),
  })
    .index("by_user_status", ["userId", "status", "createdAt"])
    .index("by_user_thread", ["userId", "mailThreadId"])
    .index("by_status", ["status", "sendingAt"])
    .index("by_mail_thread", ["mailThreadId"]),

  calendarEvents: defineTable({
    userId: v.id("users"),
    source: v.union(v.literal("google"), v.literal("orbit")),
    ...calendarEventFields,
    externalId: v.optional(v.string()),
    agenda: v.optional(v.array(v.string())),
  })
    .index("by_user", ["userId", "start"])
    .index("by_source", ["userId", "source"])
    .index("by_external", ["userId", "externalId"]),

  tasks: defineTable({
    userId: v.id("users"),
    title: v.string(),
    status: v.union(v.literal("open"), v.literal("done")),
    dueAt: v.optional(v.number()),
    source: v.optional(v.string()),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index("by_user_status", ["userId", "status", "createdAt"]),
});
