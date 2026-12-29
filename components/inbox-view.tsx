"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Loader2,
  Mail,
  Paperclip,
  PenLine,
  RefreshCw,
  SquarePen,
  Undo2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";
import { formatDateTime, initials, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { ConnectGoogleButton } from "./google-connect";
import { Attachments } from "./inbox/attachments";
import { DraftEditor } from "./inbox/draft-editor";
import { OrbitGlyph } from "./orbit-mark";
import { PageHeader } from "./page-header";
import { useThread } from "./thread-provider";
import { Badge } from "./ui/badge";
import { Button, buttonVariants } from "./ui/button";
import { Card, EmptyState, Skeleton } from "./ui/card";
import { Notice } from "./ui/field";

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="-ml-2 lg:hidden"
      onClick={onBack}
      aria-label="Back to the list"
    >
      <ArrowLeft className="size-4.5" />
    </Button>
  );
}

/** A new email. The server already holds it, so nothing typed is lost. */
function NewEmail({ id, onBack }: { id: Id<"drafts">; onBack: () => void }) {
  const drafts = useQuery(api.inbox.drafts);
  const [sent, setSent] = useState(false);
  const draft = drafts?.find((item) => item.id === id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line p-4 sm:px-5">
        <BackButton onBack={onBack} />
        <h2 className="text-lg leading-6">New email</h2>
      </header>
      <div className="scrollbar-thin flex-1 p-4 sm:px-5 lg:overflow-y-auto">
        {drafts === undefined && <Skeleton className="h-64" />}
        {draft && (
          <DraftEditor
            key={`${draft.id}-${draft.status}-${draft.locked}`}
            draft={draft}
            onSent={() => setSent(true)}
          />
        )}
        {drafts && !draft && (
          <EmptyState
            icon={<Check className="size-5" />}
            title={sent ? "Your email was sent" : "This draft is gone"}
          >
            {sent
              ? "You'll find it in the Sent folder of your Gmail."
              : "It was sent or discarded."}
          </EmptyState>
        )}
      </div>
    </div>
  );
}

function Conversation({
  id,
  account,
  onBack,
}: {
  id: Id<"mailThreads">;
  account: string;
  onBack: () => void;
}) {
  const me = useMe();
  const { ask } = useThread();
  const mail = useQuery(api.inbox.get, { threadId: id });
  const startReply = useMutation(api.inbox.startReply);
  const setWaiting = useMutation(api.inbox.setWaiting);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (mail === undefined) return <Skeleton className="m-5 h-64" />;
  if (mail === null) {
    return <EmptyState title="This email is gone">It was removed from your inbox.</EmptyState>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-3 border-b border-line p-4 sm:px-5">
        <BackButton onBack={onBack} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-6 break-words">{mail.subject}</h2>
          <p className="mt-0.5 truncate text-[13px] text-muted">
            {mail.from} · {mail.fromEmail}
          </p>
        </div>
        <a
          href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}#all/${mail.gmailId}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Open in Gmail"
          title="Open in Gmail"
          className={buttonVariants({ variant: "ghost", size: "icon", className: "-mr-2" })}
        >
          <ArrowUpRight className="size-4.5" />
        </a>
      </header>
      <div className="scrollbar-thin flex-1 space-y-3 p-4 sm:px-5 lg:overflow-y-auto">
        <div className="flex min-h-10 items-center justify-between gap-3">
          <Badge variant={mail.needsAttention ? "amber" : "neutral"} dot={mail.needsAttention}>
            {mail.needsAttention ? "Waiting on you" : "Nothing to do"}
          </Badge>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setError(null);
              setWaiting({ threadId: mail.id, waiting: !mail.needsAttention }).catch((cause) =>
                setError(messageOf(cause)),
              );
            }}
          >
            {mail.needsAttention ? <Check className="size-4" /> : <Undo2 className="size-4" />}
            {mail.needsAttention ? "No answer needed" : "I still need to answer"}
          </Button>
        </div>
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
            {message.id && message.attachments && (
              <Attachments threadId={mail.id} messageId={message.id} files={message.attachments} />
            )}
          </article>
        ))}
        {sent && <Notice tone="success">Your reply was sent.</Notice>}
        <Notice>{error}</Notice>
        {mail.drafts.map((draft) => (
          // A new version from Orbit replaces what is in the editor.
          <DraftEditor
            key={`${draft.id}-${draft.status}-${draft.locked}`}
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

type Selected = { kind: "mail"; id: Id<"mailThreads"> } | { kind: "new"; id: Id<"drafts"> };

const tabs = [
  { id: "all", label: "All" },
  { id: "waiting", label: "Waiting on you" },
  { id: "drafts", label: "Drafts" },
] as const;

function Row({
  active,
  name,
  time,
  subject,
  snippet,
  bold,
  onClick,
  children,
}: {
  active: boolean;
  name: string;
  time: number;
  subject: string;
  snippet: string;
  bold?: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active || undefined}
        className={cn(
          "flex w-full gap-3 rounded-2xl p-3 text-left transition-colors",
          active ? "bg-panel shadow-soft" : "hover:bg-hover",
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel-3 text-xs font-medium">
          {initials(name) || <PenLine className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm", bold ? "font-semibold" : "font-medium")}>
              {name || "No recipient yet"}
            </span>
            <span className="shrink-0 text-xs text-muted">{relativeTime(time)}</span>
          </span>
          <span className="block truncate text-sm text-fog">{subject}</span>
          <span className="block truncate text-[13px] text-muted">{snippet}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 empty:hidden">
            {children}
          </span>
        </span>
      </button>
    </li>
  );
}

export function InboxView() {
  const google = useQuery(api.google.status);
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("all");
  const list = useQuery(api.inbox.list, tab === "drafts" ? "skip" : { waitingOnly: tab === "waiting" });
  const drafts = useQuery(api.inbox.drafts);
  const compose = useMutation(api.inbox.compose);
  const sync = useAction(api.google.syncNow);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connection = google?.connection;
  const isOpen = (kind: Selected["kind"], id: string) =>
    selected?.kind === kind && selected.id === id;
  const back = () => setSelected(null);
  const attempt = (action: () => Promise<unknown>) => {
    setError(null);
    action().catch((cause) => setError(messageOf(cause)));
  };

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
            <>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label="Refresh"
                title="Refresh"
                disabled={connection.syncing}
                onClick={() => attempt(() => sync())}
              >
                {connection.syncing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RefreshCw className="size-4" />
                )}
              </Button>
              <Button
                variant="primary"
                className="h-11"
                onClick={() =>
                  attempt(async () => setSelected({ kind: "new", id: await compose() }))
                }
              >
                <SquarePen className="size-4" />
                New email
              </Button>
            </>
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
          <Card className={cn("flex-col p-3 lg:flex lg:min-h-0", selected ? "hidden" : "flex")}>
            <div className="mb-2 flex gap-1.5" role="group" aria-label="Filter email">
              {tabs.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={tab === item.id ? "primary" : "ghost"}
                  aria-pressed={tab === item.id}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                  {item.id === "drafts" && Boolean(drafts?.length) && (
                    <span className="tabular-nums opacity-80">{drafts?.length}</span>
                  )}
                </Button>
              ))}
            </div>
            {(tab === "drafts" ? drafts : list) === undefined && <Skeleton className="h-64" />}
            {tab !== "drafts" && list?.length === 0 && (
              <EmptyState
                title={
                  connection?.syncing && !connection.lastSyncedAt
                    ? "Fetching your email…"
                    : tab === "waiting"
                      ? "Nobody is waiting on you"
                      : "No recent email"
                }
              />
            )}
            {tab === "drafts" && drafts?.length === 0 && (
              <EmptyState title="No drafts">Replies and emails you start are kept here.</EmptyState>
            )}
            <ul className="scrollbar-thin -mx-1 space-y-1 px-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {tab !== "drafts" &&
                list?.map((mail) => (
                  <Row
                    key={mail.id}
                    active={isOpen("mail", mail.id)}
                    name={mail.from}
                    time={mail.receivedAt}
                    subject={mail.subject}
                    snippet={mail.snippet}
                    bold={mail.unread}
                    onClick={() => setSelected({ kind: "mail", id: mail.id })}
                  >
                    {mail.needsAttention && (
                      <Badge variant="amber" dot>
                        Waiting on you
                      </Badge>
                    )}
                    {mail.hasAttachments && (
                      <Badge>
                        <Paperclip className="size-3" />
                        File
                      </Badge>
                    )}
                  </Row>
                ))}
              {tab === "drafts" &&
                drafts?.map((draft) => (
                  <Row
                    key={draft.id}
                    active={isOpen("new", draft.id) || isOpen("mail", draft.threadId ?? "")}
                    name={draft.to}
                    time={draft.updatedAt}
                    subject={draft.subject || "No subject yet"}
                    snippet={draft.body}
                    onClick={() =>
                      setSelected(
                        draft.threadId
                          ? { kind: "mail", id: draft.threadId }
                          : { kind: "new", id: draft.id },
                      )
                    }
                  >
                    {draft.locked && <Badge variant="decision">Needs your approval</Badge>}
                    {draft.status === "uncertain" && <Badge variant="danger">Check if it was sent</Badge>}
                    {draft.status === "sending" && <Badge variant="working">Sending</Badge>}
                  </Row>
                ))}
            </ul>
          </Card>
          <Card className={cn("flex-col p-0 lg:flex lg:min-h-0", selected ? "flex" : "hidden")}>
            {selected?.kind === "mail" && (
              <Conversation
                key={selected.id}
                id={selected.id}
                account={connection?.email ?? ""}
                onBack={back}
              />
            )}
            {selected?.kind === "new" && (
              <NewEmail key={selected.id} id={selected.id} onBack={back} />
            )}
            {!selected && (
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
