"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { AlertTriangle, ArrowDown, Menu, MessageSquare, Plus, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatMessage } from "./chat-message";
import { Composer } from "./composer";
import { OrbitAvatar } from "./orbit-mark";
import { useThread } from "./thread-provider";
import { Welcome } from "./welcome";
import { ConversationList } from "./conversation-list";
import { PageHeader } from "./page-header";
import { Card } from "./ui/card";
import { Modal } from "./ui/modal";

function TypingBubble({ activity }: { activity?: string }) {
  return (
    <div className="flex animate-fade-up gap-3">
      <OrbitAvatar className="mt-0.5 size-8" />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-text">Orbit</span>
        <div className="flex w-fit items-center gap-1.5 rounded-xl rounded-tl-sm border border-line bg-panel-2 px-3.5 py-3">
          <span className="typing-dot size-1.5 rounded-full bg-amber" />
          <span className="typing-dot size-1.5 rounded-full bg-amber" />
          <span className="typing-dot size-1.5 rounded-full bg-amber" />
        </div>
        <span className="max-w-[300px] truncate text-xs text-faint">
          {activity ?? "working"}
        </span>
      </div>
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy="true">
      <div className="flex h-14 items-center border-b border-line px-4">
        <div className="h-3 w-40 animate-pulse rounded bg-hover" />
      </div>
      <div className="mx-auto w-full max-w-[46rem] flex-1 space-y-6 px-5 py-8">
        {[0, 1].map((index) => (
          <div key={index} className="flex gap-3">
            <div className="size-7 animate-pulse rounded-full bg-hover" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-hover" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-hover" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-hover" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChatView({ onOpenList }: { onOpenList: () => void }) {
  const { threadId, error: bootError, newThread, openLatest, takePrompt } = useThread();
  const view = useQuery(
    api.chat.getThread,
    threadId ? { threadId } : "skip",
  );
  const sendMessage = useAction(api.orchestrator.sendMessage);
  const editMessage = useAction(api.orchestrator.editMessage);
  const regenerate = useAction(api.orchestrator.regenerate);
  const cancelRun = useAction(api.orchestrator.cancelRun);
  const setFeedback = useMutation(api.messages.setFeedback);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ messageId: Id<"messages">; text: string } | null>(null);
  const [pendingEdit, setPendingEdit] = useState<{
    messageId: Id<"messages">;
    text: string;
    discarded: number;
  } | null>(null);
  const [atBottom, setAtBottom] = useState(true);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const latest = view
    ? Object.values(view.runs).sort((a, b) => b.run.createdAt - a.run.createdAt)[0]
    : undefined;
  const running = sending || latest?.run.status === "running";
  const pending = view?.pendingApprovals[0] ?? null;
  const messages = view?.messages ?? [];
  const lastMessage = messages[messages.length - 1];
  const streaming =
    Boolean(running) &&
    lastMessage?.role === "assistant" &&
    lastMessage.runId === latest?.run.id &&
    lastMessage.content.length > 0;
  const failed = latest?.run.status === "failed" && !pending;
  const lastUserMessage = [...messages].reverse().find((message) => message.role === "user");
  const lastAssistantId = [...messages].reverse().find((message) => message.role === "assistant")?._id;
  const clarification =
    latest?.run.suggestions && latest.run.status === "completed"
      ? latest.run.suggestions
      : undefined;

  // A decline updates the approval and also writes a cancellation notice that
  // references the same approval. Show its card once, on the first message
  // that references it, so one decision is never rendered twice.
  const firstApprovalMessage = new Map<string, Id<"messages">>();
  for (const message of messages) {
    if (message.approvalId && !firstApprovalMessage.has(message.approvalId)) {
      firstApprovalMessage.set(message.approvalId, message._id);
    }
  }

  const send = useCallback(
    async (text: string) => {
      if (!threadId) return false;
      setSending(true);
      setSendError(null);
      try {
        if (editing) {
          await editMessage({ messageId: editing.messageId, text });
          setEditing(null);
        } else {
          await sendMessage({ threadId, text });
        }
        setAtBottom(true);
        return true;
      } catch (cause) {
        setSendError(
          messageOf(cause, "Orbit couldn't start that request."),
        );
        return false;
      } finally {
        setSending(false);
      }
    },
    [editMessage, editing, sendMessage, threadId],
  );

  const cancel = useCallback(async () => {
    const runId = latest?.run.id;
    if (!runId) return;
    setSendError(null);
    try {
      await cancelRun({ runId: runId as Id<"agentRuns"> });
    } catch (cause) {
      setSendError(messageOf(cause, "Orbit couldn't stop that run."));
    }
  }, [cancelRun, latest?.run.id]);

  const retry = useCallback(async () => {
    if (!lastUserMessage) return;
    setSending(true);
    setSendError(null);
    try {
      await regenerate({ messageId: lastUserMessage._id });
    } catch (cause) {
      setSendError(messageOf(cause, "Orbit couldn't retry that request."));
    } finally {
      setSending(false);
    }
  }, [lastUserMessage, regenerate]);

  const feedback = useCallback(
    async (messageId: Id<"messages">, value: "up" | "down", current?: "up" | "down") => {
      try {
        await setFeedback({
          messageId,
          value: current === value ? "none" : value,
        });
      } catch (cause) {
        setSendError(messageOf(cause, "Couldn't save that feedback."));
      }
    },
    [setFeedback],
  );

  const requestEdit = useCallback(
    (messageId: Id<"messages">, text: string) => {
      const createdAt = messages.find((message) => message._id === messageId)?.createdAt ?? 0;
      const discarded = messages.filter((message) => message.createdAt > createdAt).length;
      if (discarded > 0) setPendingEdit({ messageId, text, discarded });
      else setEditing({ messageId, text });
    },
    [messages],
  );

  useEffect(() => {
    if (!threadId) void openLatest();
  }, [openLatest, threadId]);

  // Only follow the conversation while the reader is already at the end. The
  // scroll is instant on purpose: an animated scroll emits intermediate scroll
  // events, which would be mistaken for the reader moving away.
  useEffect(() => {
    if (!atBottom) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [atBottom, messages.length, latest?.run.status, lastMessage?.content.length]);

  // Anything asked from another screen starts here, once its conversation loads.
  const viewId = view?.thread._id;
  useEffect(() => {
    if (!viewId) return;
    const prompt = takePrompt(viewId);
    if (prompt) void send(prompt);
  }, [send, takePrompt, viewId]);

  if (bootError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <p role="alert" className="text-sm text-rose">
          {bootError}
        </p>
        <Button variant="primary" onClick={() => void openLatest()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!threadId || view === undefined) return <ChatSkeleton />;

  if (view === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <MessageSquare className="size-6 text-faint" />
        <p className="text-sm text-muted">This conversation no longer exists.</p>
        <Button variant="secondary" size="sm" onClick={() => void newThread()}>
          Start a new conversation
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onOpenList}
          aria-label="Open conversations"
        >
          <Menu className="size-4.5" />
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-medium">{view.thread.title}</h2>
        <Button variant="outline" size="sm" onClick={() => void newThread()}>
          <Plus className="size-4" />
          New chat
        </Button>
      </header>

      <div
        ref={scrollRef}
        onScroll={() => {
          const element = scrollRef.current;
          if (!element) return;
          setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight < 96);
        }}
        className="scrollbar-thin relative min-h-0 flex-1 overflow-y-auto"
        data-testid="chat-transcript"
      >
        <div className="mx-auto flex w-full max-w-[46rem] flex-col gap-7 px-4 py-6 sm:px-6 sm:py-8">
          {messages.length === 0 && <Welcome onPrompt={(text) => void send(text)} />}

          {messages.map((message) => {
            const entry = message.runId ? view.runs[message.runId] : undefined;
            const isLastAssistant = message._id === lastAssistantId && !streaming;
            return (
              <ChatMessage
                key={message._id}
                message={message}
                entry={entry}
                suggestions={
                  message._id === lastAssistantId && message.runId === latest?.run.id
                    ? clarification
                    : undefined
                }
                onSelect={(text) => void send(text)}
                onFeedback={
                  message.role === "assistant"
                    ? (value) => void feedback(message._id, value, message.feedback)
                    : undefined
                }
                onRegenerate={
                  message.role === "assistant" && isLastAssistant ? () => void retry() : undefined
                }
                onEdit={
                  message.role === "user" ? () => requestEdit(message._id, message.content) : undefined
                }
                onSendAgain={
                  message.role === "assistant" && !running && lastUserMessage
                    ? () => void send(lastUserMessage.content)
                    : undefined
                }
                showApproval={
                  !message.approvalId || firstApprovalMessage.get(message.approvalId) === message._id
                }
                busy={running}
                isLastAssistant={isLastAssistant}
              />
            );
          })}

          {running && !pending && !streaming && <TypingBubble activity={latest?.run.activity} />}

          {failed && latest?.run.error && (
            <div className="rounded-xl border border-rose/25 bg-rose/[0.06] p-3.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-text">That request stopped</p>
                                    <p className="mt-1 text-[13px] leading-relaxed text-muted">
                    The message above explains why. Nothing was sent.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void retry()}
                  disabled={sending}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[13px] text-text transition hover:border-amber/40 disabled:opacity-50"
                >
                  <RotateCcw className="size-3.5" />
                  Retry
                </button>
              </div>
            </div>
          )}

          <div ref={bottomRef} className="h-px w-full" />
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={() => {
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
              setAtBottom(true);
            }}
            aria-label="Jump to latest message"
            className="popover sticky bottom-3 left-1/2 z-20 mx-auto flex size-9 -translate-x-0 items-center justify-center rounded-full text-muted transition hover:text-text"
          >
            <ArrowDown className="size-4" />
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-line rounded-b-3xl">
        <div className="mx-auto w-full max-w-[46rem] px-4 pt-3 pb-3 sm:px-6 sm:pb-4">
          {sendError && (
            <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-rose/25 bg-rose/[0.07] px-3 py-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-rose" />
              <p className="flex-1 text-[13px] leading-relaxed text-rose">{sendError}</p>
              <button
                type="button"
                onClick={() => setSendError(null)}
                aria-label="Dismiss error"
                className="text-rose/70 transition hover:text-rose"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {pending && (
            <div className="mb-2.5 flex items-center gap-2 rounded-lg border border-amber/30 bg-amber/[0.07] px-3 py-2">
              <span className="size-1.5 animate-pulse-soft rounded-full bg-amber" />
              <p className="text-[13px] text-amber">
                Orbit is waiting for your approval above.
              </p>
            </div>
          )}

          <Composer
            onSend={send}
            onStop={running ? cancel : null}
            busy={running}
            blockedReason={
              pending ? "Approve or decline the pending action before sending." : null
            }
            editing={Boolean(editing)}
            initialText={editing?.text}
            onCancelEdit={() => setEditing(null)}
          />
          <div className="mt-2.5 flex items-center justify-between gap-4">
            <span
              className={cn(
                "flex shrink-0 items-center gap-1.5 text-xs tracking-wider",
                running ? "text-amber" : "text-faint",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  running ? "animate-pulse-soft bg-amber" : "bg-mint",
                )}
              />
              {running ? "Working" : "Ready"}
            </span>
            <p className="text-right text-xs leading-snug text-faint">
              Orbit never sends email without your approval.
            </p>
          </div>
        </div>
      </div>

      {pendingEdit && (
        <Modal title="Edit this message?" onClose={() => setPendingEdit(null)}>
          <p className="text-sm text-muted">
            Sending the edit replaces your message and removes{" "}
            {pendingEdit.discarded === 1 ? "the reply" : `the ${pendingEdit.discarded} messages`}{" "}
            after it. This can&apos;t be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setPendingEdit(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                setEditing({ messageId: pendingEdit.messageId, text: pendingEdit.text });
                setPendingEdit(null);
              }}
            >
              Edit message
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function ChatPage() {
  const [listOpen, setListOpen] = useState(false);
  return (
    <>
      <PageHeader kicker="Your assistant" title="Chat" />
      <div className="flex h-[calc(100dvh-13.5rem)] min-h-96 gap-3 lg:h-auto lg:min-h-0 lg:flex-1">
        <Card className="hidden w-72 shrink-0 flex-col p-0 lg:flex">
          <ConversationList />
        </Card>
        <Card className="flex flex-1 flex-col p-0">
          <ChatView onOpenList={() => setListOpen(true)} />
        </Card>
      </div>
      {listOpen && (
        <Modal title="Conversations" onClose={() => setListOpen(false)}>
          <div className="-mx-3 -mb-3 flex h-[60dvh] flex-col">
            <ConversationList onNavigate={() => setListOpen(false)} />
          </div>
        </Modal>
      )}
    </>
  );
}
