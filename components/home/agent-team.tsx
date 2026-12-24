import { CalendarDays, CheckCheck, Mail } from "lucide-react";
import Link from "next/link";
import type { Overview } from "@/lib/brief";
import { toolLabel } from "@/lib/tool-meta";
import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { buttonVariants } from "../ui/button";
import { Card, CardHeader } from "../ui/card";

const team = {
  email: { name: "Inbox", icon: Mail, tone: "from-[#7fc98b] to-[#1f7f43]", needsGoogle: true },
  calendar: {
    name: "Calendar",
    icon: CalendarDays,
    tone: "from-[#a99bf0] to-[#5b3fc4]",
    needsGoogle: false,
  },
  tasks: {
    name: "Follow-ups",
    icon: CheckCheck,
    tone: "from-[#f5a36e] to-[#d9480f]",
    needsGoogle: false,
  },
} as const;

export function AgentTeam({ data }: { data: Overview }) {
  const working = data.agents.filter((agent) => agent.working).length;
  const steps = data.agents.reduce((sum, agent) => sum + agent.stepsToday, 0);
  return (
    <Card className="flex flex-col col-span-2 lg:col-span-5">
      <CardHeader
        title="AI team"
        hint={`${working ? `${working} of 3 working` : "Ready when you are"} · ${steps} ${steps === 1 ? "step" : "steps"} today`}
        action={
          <Link href="/activity" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Activity
          </Link>
        }
      />
      <ul className="mt-4 grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-3">
        {data.agents.map((agent) => {
          const meta = team[agent.key];
          const offline = meta.needsGoogle && !data.google;
          return (
            <li
              key={agent.key}
              className="relative flex min-w-0 items-center gap-3 rounded-2xl bg-panel p-3 shadow-soft sm:min-h-36 sm:flex-col sm:items-stretch"
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white",
                  meta.tone,
                )}
              >
                <meta.icon className="size-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1 sm:mt-auto sm:flex-none">
                <h3 className="text-sm font-medium">{meta.name}</h3>
                <p className="text-[13px] text-muted">
                  {agent.lastTool
                    ? `Last: ${toolLabel(agent.lastTool).toLowerCase()}`
                    : "No work yet today"}
                </p>
              </div>
              <Badge
                variant={agent.working ? "working" : offline ? "neutral" : "success"}
                className="sm:absolute sm:top-3.5 sm:right-3"
                dot
              >
                {agent.working ? "Working" : offline ? "Not connected" : "Ready"}
              </Badge>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
