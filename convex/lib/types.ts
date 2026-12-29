export type Nullable<T> = T | null;

export type MailMessage = {
  from: string;
  body: string;
  sentAt: number;
};

export type MailThread = {
  id: string;
  from: string;
  fromEmail: string;
  subject: string;
  snippet: string;
  unread: boolean;
  needsAttention: boolean;
  labels: string[];
  receivedAt: number;
  messages: MailMessage[];
};

export type Draft = {
  id: string;
  /** Unset for a new email that answers nothing. */
  threadId?: string;
  to: string;
  subject: string;
  body: string;
  status: "draft" | "sent";
  createdAt: number;
};

export type CalendarEvent = {
  id: string;
  title: string;
  start: number;
  end: number;
  allDay?: boolean;
  location: string;
  attendees: { name: string; email: string }[];
  description: string;
  agenda?: string[];
};

export type FollowUp = {
  id: string;
  title: string;
  status: "open" | "done";
  dueAt?: number;
  source?: string;
};

export type SendReceipt = {
  draftId: string;
  to: string;
  subject: string;
  sentAt: number;
};

/**
 * The boundary between the agent's tools and the outside world.
 * Convex wires this to the signed-in user's synced Gmail and Calendar data and to
 * the Gmail send API; tests use an in-memory implementation.
 */
export interface WorkspacePort {
  searchMail(input: { query?: string; needsAttention?: boolean; limit: number }): Promise<MailThread[]>;
  getMailThread(id: string): Promise<Nullable<MailThread>>;
  createDraft(input: {
    threadId: string;
    subject: string;
    body: string;
    runId?: string;
  }): Promise<Draft>;
  getDraft(id: string): Promise<Nullable<Draft>>;
  /**
   * The draft a send should act on. Accepts a draft id, or a thread id whose
   * newest unsent draft is the intended target.
   */
  resolveDraft(draftId: string): Promise<Nullable<Draft>>;
  sendDraft(id: string): Promise<SendReceipt>;
  listEvents(input: { days: number; now: number }): Promise<CalendarEvent[]>;
  getEvent(id: string): Promise<Nullable<CalendarEvent>>;
  /** Saves a new email as a draft. Throws when an address is wrong. */
  composeEmail(input: { to: string; subject: string; body: string }): Promise<Draft>;
  /** Adds an event, in Google Calendar when it is connected, and invites the guests. */
  createEvent(input: {
    title: string;
    start: number;
    end: number;
    allDay: boolean;
    location: string;
    guests: string[];
  }): Promise<{ id: string; title: string; start: number; end: number; inGoogle: boolean }>;
  createFollowUp(input: { title: string; dueAt?: number; source?: string }): Promise<FollowUp>;
  listFollowUps(): Promise<FollowUp[]>;
}

export type ToolCategory = "email" | "calendar" | "tasks";

/** One turn of the conversation as the planner sees it. */
export type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt?: number;
};

/** Everything the runtime knows about a tool without its implementation. */
export type ToolDefinition = {
  name: string;
  label: string;
  category: ToolCategory;
  description: string;
  requiresApproval: boolean;
  /** Creates or mutates state, so it is never retried automatically. */
  sideEffect: boolean;
};

export type ToolOk = {
  ok: true;
  summary: string;
  data: unknown;
};

export type ToolError = {
  ok: false;
  summary: string;
  error: string;
};

export type ToolResult = ToolOk | ToolError;

export type ToolContext = {
  port: WorkspacePort;
  now: number;
  runId?: string;
  /** Signs drafted replies. */
  userName?: string;
  /** Times are written for the user, not for the server. */
  timeZone?: string;
  /** False when no mailbox is connected, so an empty result is not "no mail". */
  mailConnected?: boolean;
};

export type PlanStep = {
  tool: string;
  args: unknown;
  rationale: string;
};

export type PlannerContext = {
  now: number;
  timeZone?: string;
  mailConnected?: boolean;
  prompt: string;
  recentMessages: ConversationMessage[];
  mail: MailThread[];
  drafts: Draft[];
  events: CalendarEvent[];
  tasks: FollowUp[];
  /** Tool results from earlier runs in this conversation, oldest first. */
  priorObservations?: ToolObservation[];
};

/** The outcome of one tool call, fed back to the planner on the next turn. */
export type ToolObservation = {
  stepIndex: number;
  tool: string;
  args: unknown;
  ok: boolean;
  summary: string;
  error?: string;
  data?: unknown;
};

/** The planner wants these tools executed. */
export type PlanDecision = {
  kind: "tools";
  provider: string;
  steps: PlanStep[];
  note?: string;
};

/** The planner can answer without tools (a question, a greeting, a summary). */
export type ReplyDecision = {
  kind: "reply";
  provider: string;
  message: string;
  suggestions?: string[];
};

/** The request is genuinely ambiguous; ask before acting. */
export type ClarifyDecision = {
  kind: "clarify";
  provider: string;
  question: string;
  options: string[];
};

export type AgentDecision = PlanDecision | ReplyDecision | ClarifyDecision;

export type PlannerInput = {
  context: PlannerContext;
  /** Results from tool calls already executed in this run. */
  observations: ToolObservation[];
  turn: number;
};

export type PlannerResult = {
  steps: PlanStep[];
  provider: string;
  note?: string;
  /** A direct answer when no tool is needed. */
  answer?: string;
  /** Follow-up prompts the UI can offer (used by clarification). */
  suggestions?: string[];
  clarification?: { question: string; options: string[] };
  /** True when nothing matched: no steps, no grounded answer. */
  unsupported?: boolean;
};

/** Progress notifications the runtime persists so the UI can stream them. */
export type ExecutionEvent =
  | { type: "plan.created"; runId: string; turn: number; steps: PlanStep[] }
  | { type: "step.started"; runId: string; stepIndex: number; tool: string }
  | { type: "step.succeeded"; runId: string; stepIndex: number; tool: string; durationMs: number }
  | { type: "step.failed"; runId: string; stepIndex: number; tool: string; error: string }
  | { type: "approval.requested"; runId: string; stepIndex: number; tool: string }
  | { type: "run.finished"; runId: string; status: "completed" | "failed"; turns: number };
