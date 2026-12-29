"use client";

import { useQuery } from "convex/react";
import {
  Activity,
  CalendarDays,
  CheckCheck,
  LayoutGrid,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  MoreHorizontal,
  Settings,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AskDialog } from "./ask-dialog";
import { useMe, useSignOut } from "./auth-gate";
import { OrbitMark } from "./orbit-mark";
import { useTheme } from "./theme-provider";
import { Modal } from "./ui/modal";

type NavItem = { href: string; label: string; icon: LucideIcon };

const nav: NavItem[] = [
  { href: "/home", label: "Home", icon: LayoutGrid },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/inbox", label: "Inbox", icon: Mail },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/tasks", label: "Follow-ups", icon: CheckCheck },
  { href: "/approvals", label: "Approvals", icon: ShieldCheck },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
];

const ShellContext = createContext<{ openAsk: () => void; pending: number } | null>(null);

export function useShell() {
  const context = useContext(ShellContext);
  if (!context) throw new Error("useShell must be used inside AppShell.");
  return context;
}

function Dot() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-2 right-2 size-2 rounded-full bg-[#ff3b6b] ring-2 ring-panel"
    />
  );
}

function RailLink({ item, active, pending }: { item: NavItem; active: boolean; pending: number }) {
  const waiting = item.href === "/approvals" ? pending : 0;
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        aria-label={waiting ? `${item.label}, ${waiting} waiting` : item.label}
        className={cn(
          "group relative flex size-11 items-center justify-center rounded-2xl border transition-colors",
          active
            ? "border-edge bg-panel text-text shadow-soft"
            : "border-edge/70 bg-card/60 text-muted hover:bg-panel hover:text-text",
        )}
      >
        <item.icon className="size-[18px]" strokeWidth={active ? 2.3 : 1.9} />
        {waiting > 0 && <Dot />}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full z-50 ml-2 rounded-xl bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-ink-contrast opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {item.label}
        </span>
      </Link>
    </li>
  );
}

function AccountMenu({ onClose, links }: { onClose: () => void; links?: NavItem[] }) {
  const me = useMe();
  const signOut = useSignOut();
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  const row =
    "flex h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] transition-colors hover:bg-hover";

  return (
    <Modal title={me.name ?? "Your account"} onClose={onClose} className="max-w-sm">
      <p className="-mt-4 mb-3 truncate text-sm text-muted">{me.email}</p>
      {links?.map((item) => (
        <Link key={item.href} href={item.href} onClick={onClose} className={row}>
          <item.icon className="size-4.5" strokeWidth={1.9} />
          {item.label}
        </Link>
      ))}
      <button type="button" className={row} onClick={() => setTheme(next)}>
        {next === "dark" ? <Moon className="size-4.5" /> : <Sun className="size-4.5" />}
        Use the {next} theme
      </button>
      <button type="button" className={cn(row, "text-rose")} onClick={signOut}>
        <LogOut className="size-4.5" />
        Sign out
      </button>
    </Modal>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useMe();
  const pending = useQuery(api.approvals.pendingCount) ?? 0;
  const [asking, setAsking] = useState(false);
  const [menu, setMenu] = useState<"account" | "more" | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setAsking(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const shell = useMemo(() => ({ openAsk: () => setAsking(true), pending }), [pending]);
  const primary = nav.slice(0, 4);
  const more = nav.slice(4);

  return (
    <ShellContext.Provider value={shell}>
      <a
        href="#content"
        className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-ink-contrast focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Skip to content
      </a>
      <div className="min-h-dvh lg:h-dvh lg:p-4">
        <div className="flex min-h-dvh bg-shell lg:h-full lg:min-h-0 lg:rounded-[28px] lg:border-2 lg:border-edge lg:shadow-pop">
          <nav
            aria-label="Main"
            className="hidden w-[76px] shrink-0 flex-col items-center py-4 lg:flex"
          >
            <Link href="/home" aria-label="Orbit home" className="rounded-2xl">
              <OrbitMark />
            </Link>
            <ul className="mt-6 flex flex-col gap-2">
              {nav.map((item) => (
                <RailLink
                  key={item.href}
                  item={item}
                  active={pathname === item.href}
                  pending={pending}
                />
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setMenu("account")}
              aria-label={`${initials(me.name ?? me.email ?? "")}, your account`}
              className="mt-auto flex size-11 items-center justify-center rounded-2xl bg-panel text-sm font-semibold shadow-soft transition-colors hover:bg-panel-3"
            >
              {initials(me.name ?? me.email ?? "")}
            </button>
          </nav>

          <main
            id="content"
            tabIndex={-1}
            className="scrollbar-thin flex min-w-0 flex-1 flex-col px-4 pt-5 pb-28 outline-none lg:overflow-y-auto lg:pt-4 lg:pr-5 lg:pb-5 lg:pl-1"
          >
            {children}
          </main>
        </div>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex h-16 items-center justify-around rounded-full border border-edge bg-panel px-2 shadow-pop lg:hidden"
      >
        {primary.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-xs font-medium",
                active ? "bg-ink text-ink-contrast" : "text-muted",
              )}
            >
              <item.icon className="size-[18px]" strokeWidth={2} />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMenu("more")}
          aria-label={pending ? `More, ${pending} approvals waiting` : "More"}
          className={cn(
            "relative flex h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-xs font-medium",
            more.some((item) => item.href === pathname)
              ? "bg-ink text-ink-contrast"
              : "text-muted",
          )}
        >
          <MoreHorizontal className="size-[18px]" strokeWidth={2} />
          More
          {pending > 0 && <Dot />}
        </button>
      </nav>

      {asking && <AskDialog onClose={() => setAsking(false)} />}
      {menu && (
        <AccountMenu onClose={() => setMenu(null)} links={menu === "more" ? more : undefined} />
      )}
    </ShellContext.Provider>
  );
}
