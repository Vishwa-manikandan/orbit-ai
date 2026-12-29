"use client";

import { Bell, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useShell } from "./app-shell";

const isMac = () => /mac|iphone|ipad/i.test(globalThis.navigator?.userAgent ?? "");

/** The top of every screen: a small line, a large title, the ask bar, the bell. */
export function PageHeader({
  kicker,
  title,
  actions,
}: {
  kicker?: ReactNode;
  title: string;
  actions?: ReactNode;
}) {
  const { openAsk, pending } = useShell();

  return (
    <header className="mb-5 flex shrink-0 flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-56">
        {kicker && <p className="truncate text-[13px] text-muted">{kicker}</p>}
        <h1 className="text-[28px] leading-9 font-light tracking-[-0.035em] sm:text-[38px] sm:leading-[46px]">
          {title}
        </h1>
      </div>
      <div className="flex max-w-full items-center gap-2">
        {actions}
        <button
          type="button"
          onClick={openAsk}
          className="flex size-11 items-center justify-center gap-3 rounded-full bg-panel text-sm text-muted shadow-soft transition-colors hover:text-text sm:w-64 sm:justify-start sm:px-4"
        >
          <Sparkles className="size-4 shrink-0 text-text" fill="currentColor" strokeWidth={1.5} />
          <span className="sr-only sm:not-sr-only">Ask Orbit anything…</span>
          <kbd
            aria-hidden="true"
            className="ml-auto hidden rounded-lg bg-panel-2 px-2 py-0.5 font-sans text-xs sm:inline"
          >
            {isMac() ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>
        <Link
          href="/approvals"
          aria-label={pending ? `Approvals, ${pending} waiting` : "Approvals, none waiting"}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-panel shadow-soft transition-colors hover:bg-panel-2"
        >
          <Bell className="size-[18px]" fill="currentColor" strokeWidth={1.5} />
          {pending > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-2.5 right-2.5 size-2 rounded-full bg-[#ff3b6b] ring-2 ring-panel"
            />
          )}
        </Link>
      </div>
    </header>
  );
}
