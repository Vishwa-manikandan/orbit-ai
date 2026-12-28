"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { useMe } from "./auth-gate";
import { ConnectGoogleButton } from "./google-connect";
import { ProfileForm } from "./profile-form";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Notice } from "./ui/field";

const steps = ["About you", "Connect Google", "Ready"];

const promises = [
  "It reads your recent inbox and your calendar.",
  "It drafts replies, and sends only the ones you approve.",
  "You can disconnect at any time, which deletes the copies it made.",
];

/** The setup steps. The first unfinished one opens, also after a reload. */
export function WelcomeSteps() {
  const me = useMe();
  const google = useQuery(api.google.status);
  const finish = useMutation(api.users.finishOnboarding);
  const router = useRouter();
  const [skipped, setSkipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const connected = Boolean(google?.connection);
  const step = !me.name ? 0 : connected || skipped ? 2 : 1;

  async function done() {
    setLeaving(true);
    try {
      await finish();
      router.replace("/home");
    } catch (cause) {
      setError(messageOf(cause));
      setLeaving(false);
    }
  }

  return (
    <>
      <ol className="mb-5 flex gap-2" aria-label="Setup steps">
        {steps.map((name, index) => (
          <li
            key={name}
            aria-current={index === step ? "step" : undefined}
            className={cn("flex-1 text-[13px]", index === step ? "font-medium" : "text-muted")}
          >
            <span
              className={cn("mb-2 block h-1.5 rounded-full", index <= step ? "bg-ink" : "bg-panel-3")}
            />
            {index + 1}. {name}
          </li>
        ))}
      </ol>
      <Card className="p-6 sm:p-8">
        {step === 0 && (
          <>
            <Title>What should Orbit call you?</Title>
            <ProfileForm>
              <Button type="submit" variant="primary" size="lg" className="w-full">
                Continue
              </Button>
            </ProfileForm>
          </>
        )}
        {step === 1 && (
          <>
            <Title>Connect Gmail and Calendar</Title>
            <ul className="mb-6 space-y-3">
              {promises.map((text) => (
                <li key={text} className="flex gap-3 text-[15px] text-fog">
                  <Check className="mt-1 size-4 shrink-0 text-mint" strokeWidth={2.4} />
                  {text}
                </li>
              ))}
            </ul>
            {google?.available === false && (
              <Notice tone="info" className="mb-4">
                Google isn&apos;t set up on this server yet, so skip this for now. Follow-ups and
                your own calendar work without it.
              </Notice>
            )}
            <div className="flex flex-wrap gap-2">
              {google?.available && (
                <ConnectGoogleButton variant="primary" size="lg">
                  Connect Google
                </ConnectGoogleButton>
              )}
              <Button size="lg" onClick={() => setSkipped(true)}>
                Skip for now
              </Button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <Title>You&apos;re set, {me.name?.split(" ")[0]}</Title>
            <p className="mb-6 text-[15px] text-fog">
              {connected
                ? "Orbit is fetching your recent email and calendar. Your home screen fills in as it arrives."
                : "Start with a follow-up or an event. You can connect Google later in Settings."}
            </p>
            <Notice className="mb-4">{error}</Notice>
            <Button variant="primary" size="lg" onClick={() => void done()} disabled={leaving}>
              {leaving && <Loader2 className="size-4 animate-spin" />}
              Open Orbit
            </Button>
          </>
        )}
      </Card>
    </>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="mb-5 text-[28px] leading-9 font-light tracking-[-0.03em]">{children}</h1>
  );
}
