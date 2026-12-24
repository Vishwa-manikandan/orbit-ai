import { CalendarDays, CheckCheck, Mail } from "lucide-react";
import type { ReactNode } from "react";
import { OrbitMark } from "@/components/orbit-mark";

const points = [
  { icon: Mail, text: "See which emails are waiting for your answer, and draft replies." },
  { icon: CalendarDays, text: "Walk into meetings prepared, and spot clashes early." },
  { icon: CheckCheck, text: "Nothing is sent until you approve the exact words." },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh p-3 sm:p-5">
      <div className="grid w-full gap-5 rounded-[28px] border-2 border-edge bg-shell p-4 sm:p-6 lg:grid-cols-2">
        <main className="flex flex-col">
          <div className="flex items-center gap-3">
            <OrbitMark />
            <span className="text-lg font-medium tracking-tight">Orbit</span>
          </div>
          <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
            {children}
          </div>
        </main>
        <aside className="tile-orange hidden flex-col justify-end rounded-3xl p-8 lg:flex">
          <div className="rounded-3xl bg-card p-7 shadow-pop">
            <p className="text-2xl leading-8 font-light text-balance tracking-[-0.02em]">
              An assistant for your email, calendar and follow-ups.
            </p>
            <ul className="mt-5 space-y-3">
              {points.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-[15px] text-fog">
                  <Icon className="mt-0.5 size-4.5 shrink-0" strokeWidth={1.8} />
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
