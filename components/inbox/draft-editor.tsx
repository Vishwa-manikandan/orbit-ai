"use client";

import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Loader2, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { parseRecipients } from "@/convex/lib/email";
import { messageOf } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "../ui/button";
import { Notice, inputClass } from "../ui/field";
import { Modal } from "../ui/modal";

export type Draft = FunctionReturnType<typeof api.inbox.drafts>[number];

const SAVE_AFTER_MS = 900;

/**
 * Writes a reply or a new email. It saves by itself a moment after the last
 * change and when it closes. Sending always asks once more.
 */
export function DraftEditor({ draft, onSent }: { draft: Draft; onSent: () => void }) {
  const isNew = draft.threadId === null;
  const save = useMutation(api.inbox.saveDraft);
  const discard = useMutation(api.inbox.discardDraft);
  const send = useAction(api.google.sendFromInbox);
  const [value, setValue] = useState({ to: draft.to, subject: draft.subject, body: draft.body });
  const [saved, setSaved] = useState<"idle" | "changed" | "saving" | "saved">("idle");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What was typed and not stored yet. Read by timers and on closing.
  const unsaved = useRef<typeof value | null>(null);

  const recipients = parseRecipients(value.to);

  async function store() {
    const text = unsaved.current;
    if (!text) return;
    unsaved.current = null;
    const to = parseRecipients(text.to);
    await save({
      draftId: draft.id,
      subject: text.subject,
      body: text.body,
      // A half-typed address waits; the words are saved either way.
      ...(isNew && (to.ok || !text.to.trim()) ? { to: text.to } : {}),
    }).catch((cause) => {
      unsaved.current ??= text;
      throw cause;
    });
  }
  const latestStore = useRef(store);
  useEffect(() => {
    latestStore.current = store;
  });

  useEffect(() => {
    if (saved !== "changed") return;
    const timer = setTimeout(() => {
      setSaved("saving");
      latestStore.current().then(
        () => setSaved((state) => (state === "saving" ? "saved" : state)),
        (cause) => {
          setSaved("idle");
          setError(messageOf(cause, "Your last changes aren't saved. Check your connection."));
        },
      );
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [saved, value]);

  useEffect(
    () => () => {
      latestStore.current().catch(() => {});
    },
    [],
  );

  function edit(change: Partial<typeof value>) {
    const next = { ...value, ...change };
    unsaved.current = next;
    setValue(next);
    setSaved("changed");
    setError(null);
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(messageOf(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const removeDraft = () =>
    run(() => {
      unsaved.current = null;
      return discard({ draftId: draft.id });
    });

  if (draft.locked) {
    return (
      <div className="rounded-2xl bg-panel p-4 shadow-soft" data-testid="draft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 truncate text-[13px] text-muted">
            To {draft.to} · {draft.subject}
          </p>
          <Link href="/approvals" className={buttonVariants({ variant: "primary", size: "sm" })}>
            Approve or decline
          </Link>
        </div>
        <p className="mt-3 text-[15px] leading-6 break-words whitespace-pre-wrap text-fog">
          {draft.body}
        </p>
        <Notice tone="info" className="mt-3">
          This draft is waiting for your approval. You can change it after you decline.
        </Notice>
      </div>
    );
  }

  if (draft.status !== "draft") {
    return (
      <div className="rounded-2xl bg-panel p-4 shadow-soft">
        <p className="flex items-center gap-2 text-sm">
          {draft.status === "sending" ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Sending to {draft.to}…
            </>
          ) : (
            `Gmail didn't confirm the email to ${draft.to}. Check your Sent folder before writing it again.`
          )}
        </p>
        {draft.status === "uncertain" && (
          <Button size="sm" className="mt-3" disabled={busy} onClick={() => void removeDraft()}>
            I&apos;ve checked, remove it
          </Button>
        )}
        <Notice className="mt-3">{error}</Notice>
      </div>
    );
  }

  async function review() {
    if (isNew && !recipients.ok) return setError(recipients.error);
    if (isNew && !value.subject.trim()) return setError("Add a subject before sending.");
    if (await run(store)) {
      setSaved("saved");
      setConfirming(true);
    }
  }

  return (
    <div className="rounded-2xl bg-panel p-4 shadow-soft" data-testid="draft">
      {isNew ? (
        <input
          value={value.to}
          onChange={(event) => edit({ to: event.target.value })}
          aria-label="To"
          placeholder="To: one or more addresses, separated by commas"
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={2000}
          autoFocus={!draft.to}
          className={cn(inputClass, "mb-2")}
        />
      ) : (
        <p className="mb-3 truncate text-[13px] text-muted">Your reply to {draft.to}</p>
      )}
      <input
        value={value.subject}
        onChange={(event) => edit({ subject: event.target.value })}
        aria-label="Subject"
        placeholder="Subject"
        maxLength={300}
        className={cn(inputClass, "mb-2")}
      />
      <textarea
        value={value.body}
        onChange={(event) => edit({ body: event.target.value })}
        aria-label={isNew ? "Your email" : "Your reply"}
        placeholder={isNew ? "Write your email" : "Write your reply"}
        rows={isNew ? 12 : 8}
        maxLength={8000}
        className={cn(inputClass, "h-auto resize-y py-3 leading-6")}
      />
      <Notice className="mt-3">{error}</Notice>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={busy || !value.body.trim()}
          onClick={() => void review()}
        >
          <Send className="size-4" />
          Send…
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void removeDraft()}>
          <Trash2 className="size-4" />
          Discard
        </Button>
        <span role="status" className="ml-auto text-[13px] text-muted">
          {saved === "saved" ? "Saved" : saved === "idle" ? "" : "Saving…"}
        </span>
      </div>
      {confirming && (
        <Modal
          title={isNew ? "Send this email?" : "Send this reply?"}
          onClose={() => setConfirming(false)}
        >
          <p className="text-sm break-words text-muted">
            To <strong className="font-medium text-text">{draft.to}</strong>. An email can&apos;t be
            taken back once it&apos;s sent.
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
