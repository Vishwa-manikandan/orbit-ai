"use client";

import { useStartChangeEmail } from "@convex-dev/auth/methods/email-password/react";
import { useAction, useConvex, useMutation } from "convex/react";
import { Download, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { authMessage, messageOf } from "@/lib/errors";
import { saveFile } from "@/lib/save-file";
import { useMe, useSignOut } from "../auth-gate";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { Field, Notice } from "../ui/field";
import { Modal } from "../ui/modal";

type Result = { tone: "error" | "success"; text: string } | null;

const valuesOf = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;

function EmailForm() {
  const me = useMe();
  const { startChangeEmail, pending } = useStartChangeEmail(api.auth);
  const [result, setResult] = useState<Result>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = valuesOf(form);
    const newEmail = values.email.trim();
    const outcome = await startChangeEmail({ newEmail, currentPassword: values.password });
    if (outcome.success) {
      form.reset();
      setResult({
        tone: "success",
        text: `Open the link we sent to ${newEmail} in this browser. Until then, ${me.email} stays your address.`,
      });
      return;
    }
    const { error } = outcome.userError;
    setResult({
      tone: "error",
      text:
        error === "INVALID_CREDENTIALS"
          ? "Your password isn't right."
          : error === "EMAIL_TAKEN"
            ? "Another account already uses that email."
            : authMessage(outcome.userError),
    });
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="New email" name="email" type="email" autoComplete="email" required autoFocus />
      <Field
        label="Your password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Send the link
      </Button>
    </form>
  );
}

function PasswordForm() {
  const change = useMutation(api.auth.changePassword);
  const [result, setResult] = useState<Result>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = valuesOf(form);
    setBusy(true);
    try {
      const outcome = await change({
        currentPassword: values.current,
        newPassword: values.next,
        signOutOtherSessions: true,
      });
      if (outcome.success) {
        form.reset();
        setResult({ tone: "success", text: "Password changed. Other devices were signed out." });
      } else {
        setResult({
          tone: "error",
          text:
            outcome.userError.error === "INVALID_CREDENTIALS"
              ? "Your current password isn't right."
              : authMessage(outcome.userError),
        });
      }
    } catch (cause) {
      setResult({ tone: "error", text: messageOf(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        required
        autoFocus
      />
      <Field
        label="New password"
        name="next"
        type="password"
        autoComplete="new-password"
        minLength={10}
        required
        hint="At least 10 characters."
      />
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      <Button type="submit" variant="primary" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        Save password
      </Button>
    </form>
  );
}

export function SignInCard() {
  const me = useMe();
  const [open, setOpen] = useState<"email" | "password" | null>(null);

  return (
    <Card>
      <CardHeader title="Signing in" />
      <dl className="mt-3 divide-y divide-line">
        <div className="flex items-center gap-3 pb-3">
          <div className="min-w-0 flex-1">
            <dt className="text-sm font-medium">Email</dt>
            <dd className="truncate text-[13px] text-muted">{me.email}</dd>
          </div>
          <Button onClick={() => setOpen("email")}>Change email</Button>
        </div>
        <div className="flex items-center gap-3 pt-3">
          <div className="min-w-0 flex-1">
            <dt className="text-sm font-medium">Password</dt>
            <dd className="text-[13px] text-muted">Changing it signs out other devices</dd>
          </div>
          <Button onClick={() => setOpen("password")}>Change password</Button>
        </div>
      </dl>
      {open && (
        <Modal
          title={open === "email" ? "Change your email" : "Change your password"}
          onClose={() => setOpen(null)}
        >
          {open === "email" ? <EmailForm /> : <PasswordForm />}
        </Modal>
      )}
    </Card>
  );
}

const TABLES = [
  "threads",
  "agentRuns",
  "executions",
  "approvals",
  "auditEvents",
  "mailThreads",
  "drafts",
  "calendarEvents",
  "tasks",
] as const;

/** Names a person would recognise, instead of the ones in the database. */
const SECTION: Record<(typeof TABLES)[number], string> = {
  threads: "conversations",
  agentRuns: "requests",
  executions: "steps",
  approvals: "approvals",
  auditEvents: "history",
  mailThreads: "email",
  drafts: "drafts",
  calendarEvents: "calendar",
  tasks: "followUps",
};

type Page = { rows: unknown[]; isDone: boolean; cursor: string };

async function readAll(read: (cursor: string | null) => Promise<Page>): Promise<unknown[]> {
  const rows: unknown[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: Page = await read(cursor);
    rows.push(...page.rows);
    if (page.isDone) return rows;
    cursor = page.cursor;
  }
}

export function ExportCard() {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const file: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        account: await convex.query(api.account.exportProfile, {}),
      };
      for (const table of TABLES) {
        file[SECTION[table]] = await readAll((cursor) =>
          convex.query(api.account.exportPage, {
            table,
            paginationOpts: { numItems: 20, cursor },
          }),
        );
      }
      for (const conversation of file.conversations as Record<string, unknown>[]) {
        conversation.messages = await readAll((cursor) =>
          convex.query(api.account.exportMessages, {
            threadId: conversation._id as Id<"threads">,
            paginationOpts: { numItems: 200, cursor },
          }),
        );
      }
      const day = new Date().toISOString().slice(0, 10);
      saveFile(`orbit-data-${day}.json`, JSON.stringify(file, null, 2), "application/json");
    } catch (cause) {
      setError(messageOf(cause, "The download didn't finish. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Your data"
        hint="Everything Orbit keeps about you, in one JSON file"
        action={
          <Button disabled={busy} onClick={() => void download()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            Download
          </Button>
        }
      />
      <Notice className="mt-3">{error}</Notice>
    </Card>
  );
}

export function DeleteCard() {
  const deleteAccount = useAction(api.account.deleteAccount);
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setError(null);
    try {
      const problem = await deleteAccount({ password });
      if (!problem) return signOut();
      setError(problem);
      setBusy(false);
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Delete account"
        hint="Removes your account and everything in it"
        action={
          <Button variant="danger" onClick={() => setOpen(true)}>
            Delete…
          </Button>
        }
      />
      {open && (
        <Modal title="Delete your account?" onClose={() => !busy && setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-muted">
              Your conversations, follow-ups, drafts, and the copies of your email and calendar are
              deleted, and Orbit gives up its access to Google. Nothing changes in your Google
              account. This can&apos;t be undone.
            </p>
            <Field
              label="Your password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
            />
            <Notice>{error}</Notice>
            <div className="flex justify-end gap-2">
              <Button disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                Delete for good
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
