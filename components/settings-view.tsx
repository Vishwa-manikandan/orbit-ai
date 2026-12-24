"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { authMessage, messageOf } from "@/lib/errors";
import { relativeTime } from "@/lib/format";
import { useMe, useSignOut } from "./auth-gate";
import { ConnectGoogleButton } from "./google-connect";
import { PageHeader } from "./page-header";
import { ProfileForm } from "./profile-form";
import { useTheme } from "./theme-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardHeader, Skeleton } from "./ui/card";
import { Field, Notice } from "./ui/field";
import { Modal } from "./ui/modal";

function GoogleCard() {
  const status = useQuery(api.google.status);
  const sync = useAction(api.google.syncNow);
  const disconnect = useAction(api.google.disconnect);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connection = status?.connection;
  const lost = connection?.status === "needs_reconnect";
  const run = (action: () => Promise<unknown>) => {
    setError(null);
    action().catch((cause) => setError(messageOf(cause)));
  };

  return (
    <Card>
      <CardHeader
        title="Google"
        hint="Gmail and Google Calendar"
        action={
          status && (
            <Badge variant={!connection ? "neutral" : lost ? "danger" : "success"} dot>
              {!connection ? "Not connected" : lost ? "Reconnect needed" : "Connected"}
            </Badge>
          )
        }
      />
      <div className="mt-4 text-sm text-fog">
        {status === undefined && <Skeleton className="h-16" />}
        {status && !connection && (
          <>
            <p>
              {status.available
                ? "Orbit reads your recent inbox and calendar, and sends only the replies you approve. You can disconnect at any time."
                : "Google isn't set up on this Orbit server yet. Whoever runs it needs to add the Google keys first."}
            </p>
            {status.available && (
              <div className="mt-4">
                <ConnectGoogleButton variant="primary" />
              </div>
            )}
          </>
        )}
        {connection && (
          <>
            <p>
              {connection.email}
              <span className="text-muted">
                {connection.syncing
                  ? " · updating now"
                  : connection.lastSyncedAt
                    ? ` · updated ${relativeTime(connection.lastSyncedAt)}`
                    : ""}
              </span>
            </p>
            <Notice className="mt-3">{connection.lastError}</Notice>
            <div className="mt-4 flex flex-wrap gap-2">
              {lost ? (
                <ConnectGoogleButton variant="primary">Reconnect</ConnectGoogleButton>
              ) : (
                <Button disabled={connection.syncing} onClick={() => run(() => sync())}>
                  {connection.syncing && <Loader2 className="size-4 animate-spin" />}
                  Refresh now
                </Button>
              )}
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Disconnect
              </Button>
            </div>
          </>
        )}
        <Notice className="mt-3">{error}</Notice>
      </div>
      {confirming && (
        <Modal title="Disconnect Google?" onClose={() => setConfirming(false)}>
          <p className="text-sm text-muted">
            Orbit gives up its access and deletes the emails, drafts and events it copied from
            Google. Nothing changes in your Google account.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirming(false);
                run(() => disconnect());
              }}
            >
              Disconnect
            </Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function PasswordCard() {
  const change = useMutation(api.auth.changePassword);
  const [result, setResult] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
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
    <Card>
      <CardHeader title="Password" />
      <form onSubmit={save} className="mt-4 space-y-4">
        <Field
          label="Current password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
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
        <Button type="submit" disabled={busy}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

export function SettingsView() {
  const me = useMe();
  const { theme, setTheme } = useTheme();
  const signOut = useSignOut();
  const runtime = useQuery(api.runtime.status);

  return (
    <>
      <PageHeader kicker={me.email} title="Settings" />
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <div className="grid gap-3">
          <Card>
            <CardHeader title="You" />
            <div className="mt-4">
              <ProfileForm>
                <Button type="submit" variant="primary">
                  Save
                </Button>
              </ProfileForm>
            </div>
          </Card>
          <PasswordCard />
        </div>
        <div className="grid gap-3">
          <GoogleCard />
          <Card>
            <CardHeader
              title="How Orbit understands you"
              action={
                runtime && (
                  <Badge variant={runtime.kind === "llm" ? "success" : "neutral"}>
                    {runtime.kind === "llm" ? runtime.model : "Basic requests"}
                  </Badge>
                )
              }
            />
            <p className="mt-3 text-sm text-fog">
              {runtime?.kind === "llm"
                ? "Orbit uses a language model, so you can ask in your own words. The emails and events a request needs are sent to that model."
                : "This server has no language model yet, so Orbit understands a set of common requests: finding and summarizing email, drafting replies, your meetings and clashes, and follow-ups."}
            </p>
          </Card>
          <Card>
            <CardHeader title="Appearance" />
            <div className="mt-4 flex gap-2" role="group" aria-label="Theme">
              {(["light", "dark"] as const).map((value) => (
                <Button
                  key={value}
                  variant={theme === value ? "primary" : "secondary"}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  {value === "light" ? "Light" : "Dark"}
                </Button>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader
              title="Sign out"
              hint="On this device"
              action={<Button onClick={signOut}>Sign out</Button>}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
