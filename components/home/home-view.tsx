"use client";

import { useQuery } from "convex/react";
import { ArrowRight, CalendarClock, ListChecks, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { brief, greeting, hourIn, type Overview } from "@/lib/brief";
import { formatLongDay, formatTime } from "@/lib/format";
import { prompts } from "@/lib/suggestions";
import { useNow } from "@/lib/use-now";
import { useShell } from "../app-shell";
import { useMe } from "../auth-gate";
import { ConnectGoogleButton } from "../google-connect";
import { OrbitAvatar, OrbitGlyph } from "../orbit-mark";
import { PageHeader } from "../page-header";
import { useThread } from "../thread-provider";
import { Button } from "../ui/button";
import { Card, Skeleton } from "../ui/card";
import { AgentTeam } from "./agent-team";
import { ApprovalsCard } from "./approvals-card";
import { Priorities } from "./priorities";
import { ScheduleCard } from "./schedule-card";
import { StatTile } from "./stat-tile";

const chips = [
  { icon: ShieldAlert, label: "What needs me?", prompt: prompts.triage },
  { icon: CalendarClock, label: "Prepare my next meeting", prompt: prompts.prepare },
  { icon: ListChecks, label: "My follow-ups", prompt: prompts.followUps },
];

function BriefCard({ data, now }: { data: Overview; now: number }) {
  const { openAsk } = useShell();
  const { ask } = useThread();
  const needsGoogle = !data.google || data.google.status === "needs_reconnect";

  return (
    <Card className="flex flex-col col-span-2 lg:col-span-8">
      <div className="flex items-center gap-3">
        <OrbitAvatar />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-medium">Orbit</h2>
          <p className="text-[13px] text-muted">Your brief · {formatTime(now, data.timeZone)}</p>
        </div>
        <Button variant="outline" onClick={openAsk}>
          <OrbitGlyph className="size-4 text-amber" />
          Talk to Orbit
        </Button>
      </div>
      <p
        data-testid="brief"
        className="my-5 max-w-[42rem] flex-1 text-[21px] leading-[1.35] font-light tracking-[-0.02em] sm:text-[24px]"
      >
        {brief(data, now)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <Button
            key={chip.label}
            variant="outline"
            className="px-3.5"
            onClick={() => void ask(chip.prompt)}
          >
            <chip.icon className="size-4" strokeWidth={2} />
            {chip.label}
          </Button>
        ))}
        {needsGoogle ? (
          <span className="sm:ml-auto">
            <ConnectGoogleButton variant="primary">
              {data.google ? "Reconnect Google" : "Connect Google"}
            </ConnectGoogleButton>
          </span>
        ) : (
          <Link
            href="/activity"
            className="flex h-10 items-center gap-2 rounded-full px-2 text-sm font-medium hover:underline sm:ml-auto"
          >
            See what I did
            <ArrowRight className="size-4" />
          </Link>
        )}
      </div>
    </Card>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid gap-3 lg:grid-cols-12" aria-busy="true">
      <Skeleton className="h-56 lg:col-span-8" />
      <Skeleton className="h-56 lg:col-span-4" />
      <Skeleton className="h-56 lg:col-span-3" />
      <Skeleton className="h-56 lg:col-span-3" />
      <Skeleton className="h-56 lg:col-span-6" />
    </div>
  );
}

export function HomeView() {
  const me = useMe();
  const now = useNow();
  const timeZone = me.timeZone ?? "UTC";
  const data = useLatest(useQuery(api.home.overview, { now }));
  const firstName = me.name?.split(" ")[0];
  const hello = greeting(hourIn(now, timeZone));

  return (
    <>
      <PageHeader
        kicker={formatLongDay(now, timeZone)}
        title={firstName ? `${hello}, ${firstName}` : hello}
      />
      {data ? (
        <div className="grid grid-cols-2 gap-3 lg:flex-1 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr]">
          <BriefCard data={data} now={now} />
          <ApprovalsCard data={data} />
          <FollowUpTile data={data} />
          <InboxTile data={data} />
          <ScheduleCard data={data} now={now} />
          <Priorities data={data} now={now} />
          <AgentTeam data={data} />
        </div>
      ) : (
        <HomeSkeleton />
      )}
    </>
  );
}

function FollowUpTile({ data }: { data: Overview }) {
  const { open, overdue, doneThisWeek } = data.tasks;
  const total = open + doneThisWeek;
  return (
    <StatTile
      tone="green"
      href="/tasks"
      title="Follow-ups"
      value={open}
      status={overdue ? `${overdue} overdue` : open ? "On track" : "All clear"}
      detail={doneThisWeek ? `${doneThisWeek} done this week` : "open"}
      progress={total ? doneThisWeek / total : 0}
      progressLabel={`${doneThisWeek} of ${total} finished this week`}
    />
  );
}

function InboxTile({ data }: { data: Overview }) {
  const { waiting, total } = data.inbox;
  return (
    <StatTile
      tone="orange"
      href="/inbox"
      title="Inbox"
      value={data.google ? waiting : null}
      status={!data.google ? "Not connected" : waiting ? "Waiting on you" : "All answered"}
      detail={data.google ? `of ${total} recent` : undefined}
      progress={total ? (total - waiting) / total : 0}
      progressLabel={`${total - waiting} of ${total} recent emails need nothing from you`}
    />
  );
}

/** Keeps the last result while the next minute's query loads, so nothing blinks. */
function useLatest<T>(value: T | undefined): T | undefined {
  const [latest, setLatest] = useState(value);
  if (value !== undefined && value !== latest) setLatest(value);
  return value ?? latest;
}
