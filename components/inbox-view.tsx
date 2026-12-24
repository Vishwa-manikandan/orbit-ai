"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, Loader2, Mail, PenLine, RefreshCw, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";
import { formatDateTime, initials, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { ConnectGoogleButton } from "./google-connect";
import { OrbitGlyph } from "./orbit-mark";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, EmptyState, Skeleton } from "./ui/card";
import { Notice, inputClass } from "./ui/field";
import { Modal } from "./ui/modal";

type MailDetail = NonNullable<FunctionReturnType<typeof api.inbox.get>>;
type Draft = MailDetail["drafts"][number];

function DraftEditor({ draft, onSent }: { draft: Draft; onSent: () => void }) {
  const save = useMutation(api.inbox.saveDraft);
  const discard = useMutation(api.inbox.discardDraft);
  const send = useAction(api.google.sendReply);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const changed = subject !== draft.subject || body !== draft.body;

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (done) setNotice({ tone: "success", text: done });
      return true;
    } catch (cause) {
      setNotice({ tone: "error", text: messageOf(cause) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (draft.status !== "draft") {
    return (
      <div className="rounded-2xl bg-panel p-4 shadow-soft">
        <p className="text-sm">
          {draft.status === "sending"
            ? "Sending your reply…"
            : "Gmail didn't confirm this reply. Check your Sent folder before writing it again."}
        </p>
        {draft.status === "uncertain" && (
          <Button
            size="sm"
            className="mt-3"
            onClick={() => void run(() => discard({ draftId: draft.id }))}
          >
            I&apos;ve checked, remove it
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-panel p-4 shadow-soft" data-testid="draft">
      <p className="mb-3 truncate text-[13px] text-muted">Your reply to {draft.to}</p>
      <input
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
        aria-label="Subject"
        maxLength={300}
        className={cn(inputClass, "mb-2")}
      />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-label="Your reply"
        placeholder="Write your reply"
        rows={8}
        maxLength={8000}
        className={cn(inputClass, "h-auto resize-y py-3 leading-6")}
      />
      {notice && (
        <Notice tone={notice.tone} className="mt-3">
          {notice.text}
        </Notice>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={busy || !body.trim()}
          onClick={async () => {
            if (changed && !(await run(() => save({ draftId: draft.id, subject, body })))) return;
            setConfirming(true);
          }}
        >
          <Send className="size-4" />
          Send…
        </Button>
        <Button
          disabled={busy || !changed || !body.trim()}
          onClick={() => void run(() => save({ draftId: draft.id, subject, body }), "Draft saved.")}
        >
          Save draft
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => void run(() => discard({ draftId: draft.id }))}
        >
          <Trash2 className="size-4" />
          Discard
        </Button>
      </div>
      {confirming && (
        <Modal title="Send this reply?" onClose={() => setConfirming(false)}>
          <p className="text-sm text-muted">
            To <strong className="font-medium text-text">{draft.to}</strong>. An email can&apos;t be taken
            back once it&apos;s sent.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirming(false)}>Keep editing</Button>
            <Button
              variant="primary"
              onClick={async () => {
                setConfirming(false);
                // `updatedAt` names the version on screen; a newer one is refused.
                if (await run(() => send({ draftId: draft.id, seenAt: draft.updatedAt }))) onSent();
              }}
            >
              Send now
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Conversation({ id, onBack }: { id: Id<"mailThreads">; onBack: () => void }) {
  const me = useMe();
  const { ask } = useThread();
  const mail = useQuery(api.inbox.get, { threadId: id });
  const startReply = useMutation(api.inbox.startReply);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (mail === undefined) return <Skeleton className="m-5 h-64" />;
  if (mail === null) {
    return <EmptyState title="This email is gone">It was removed from your inbox.</EmptyState>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-3 border-b border-line p-4 sm:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 lg:hidden"
          onClick={onBack}
          aria-label="Back to the list"
        >
          <ArrowLeft className="size-4.5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-6 break-words">{mail.subject}</h2>
          <p className="mt-0.5 truncate text-[13px] text-muted">
            {mail.from} · {mail.fromEmail}
          </p>
        </div>
        {mail.needsAttention && (
          <Badge variant="amber" dot>
            Waiting on you
          </Badge>
        )}
      </header>
      <div className="scrollbar-thin flex-1 space-y-3 p-4 sm:px-5 lg:overflow-y-auto">
        {mail.messages.map((message, index) => (
          <article key={index} className="rounded-2xl bg-panel p-4 shadow-soft">
            <div className="mb-2 flex justify-between gap-3 text-[13px]">
              <h3 className="font-medium">{message.from}</h3>
              <time className="shrink-0 text-muted">
                {formatDateTime(message.sentAt, me.timeZone ?? undefined)}
              </time>
            </div>
            <p className="text-[15px] leading-6 break-words whitespace-pre-wrap text-fog">
              {message.body}
            </p>
          </article>
        ))}
        {sent && <Notice tone="success">Your reply was sent.</Notice>}
        <Notice>{error}</Notice>
        {mail.drafts.map((draft) => (
          // A new version from Orbit replaces what is in the editor.
          <DraftEditor
            key={`${draft.id}-${draft.status}`}
            draft={draft}
            onSent={() => setSent(true)}
          />
        ))}
        {mail.drafts.length === 0 && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => {
                setSent(false);
                startReply({ threadId: mail.id }).catch((cause) => setError(messageOf(cause)));
              }}
            >
              <PenLine className="size-4" />
              Write a reply
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void ask(`Draft a reply to ${mail.from} about “${mail.subject}”`)
              }
            >
              <OrbitGlyph className="size-4 text-amber" />
              Let Orbit draft it
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function InboxView() {
  const google = useQuery(api.google.status);
  const [waitingOnly, setWaitingOnly] = useState(false);
  const list = useQuery(api.inbox.list, { waitingOnly });
  const sync = useAction(api.google.syncNow);
  const [selected, setSelected] = useState<Id<"mailThreads"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connection = google?.connection;

  return (
    <>
      <PageHeader
        kicker={
          connection
            ? connection.lastSyncedAt
              ? `${connection.email} · updated ${relativeTime(connection.lastSyncedAt)}`
              : connection.email
            : "Your email"
        }
        title="Inbox"
        actions={
          connection && (
            <Button
              variant="outline"
              className="h-11"
              disabled={connection.syncing}
              onClick={() => {
                setError(null);
                sync().catch((cause) => setError(messageOf(cause)));
              }}
            >
              {connection.syncing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Refresh
            </Button>
          )
        }
      />
      <Notice className="mb-3">{error ?? connection?.lastError}</Notice>
      {google && !connection ? (
        <Card className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={<Mail className="size-5" />}
            title="Connect Gmail to see your email here"
            action={google.available && <ConnectGoogleButton variant="primary" size="lg" />}
          >
            {google.available
              ? "Orbit reads your recent inbox, shows what is waiting on you, and drafts replies. It sends only what you approve."
              : "Google isn't set up on this Orbit server yet. Whoever runs it needs to add the Google keys first."}
          </EmptyState>
        </Card>
      ) : (
        <div className="grid flex-1 gap-3 lg:min-h-0 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card
            className={cn("flex-col p-3 lg:flex lg:min-h-0", selected ? "hidden" : "flex")}
          >
            <div className="mb-2 flex gap-1.5" role="group" aria-label="Filter email">
              {[false, true].map((value) => (
                <Button
                  key={String(value)}
                  size="sm"
                  variant={waitingOnly === value ? "primary" : "ghost"}
                  aria-pressed={waitingOnly === value}
                  onClick={() => setWaitingOnly(value)}
                >
                  {value ? "Waiting on you" : "All"}
                </Button>
              ))}
            </div>
            {list === undefined && <Skeleton className="h-64" />}
            {list?.length === 0 && (
              <EmptyState
                title={waitingOnly ? "Nobody is waiting on you" : "No recent email"}
              />
            )}
            <ul className="scrollbar-thin -mx-1 space-y-1 px-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {list?.map((mail) => (
                <li key={mail.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(mail.id)}
                    aria-current={selected === mail.id || undefined}
                    className={cn(
                      "flex w-full gap-3 rounded-2xl p-3 text-left transition-colors",
                      selected === mail.id ? "bg-panel shadow-soft" : "hover:bg-hover",
                    )}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel-3 text-xs font-medium">
                      {initials(mail.from)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn("truncate text-sm", mail.unread ? "font-semibold" : "font-medium")}
                        >
                          {mail.from}
                        </span>
                        <span className="shrink-0 text-xs text-muted">
                          {relativeTime(mail.receivedAt)}
                        </span>
                      </span>
                      <span className="block truncate text-sm text-fog">{mail.subject}</span>
                      <span className="block truncate text-[13px] text-muted">{mail.snippet}</span>
                      {mail.needsAttention && (
                        <Badge variant="amber" className="mt-1.5" dot>
                          Waiting on you
                        </Badge>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <Card
            className={cn("flex-col p-0 lg:flex lg:min-h-0", selected ? "flex" : "hidden")}
          >
            {selected ? (
              <Conversation key={selected} id={selected} onBack={() => setSelected(null)} />
            ) : (
              <div className="flex flex-1 items-center justify-center">
                <EmptyState icon={<Mail className="size-5" />} title="Choose an email to read" />
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
