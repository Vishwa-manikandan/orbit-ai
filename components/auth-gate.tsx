"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { usePathname, useRouter } from "next/navigation";
import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import { SIGNED_OUT } from "@/convex/lib/errors";
import { messageOf } from "@/lib/errors";
import { OrbitMark } from "./orbit-mark";

type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;

const MeContext = createContext<{ me: Me; signOut: () => void } | null>(null);

/**
 * When a session ends elsewhere, open screens can hear about it from a refused
 * query before the redirect happens. That is not a crash.
 */
class SessionBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch() {
    // If the session turns out to be fine, show the screen again.
    this.timer = setTimeout(() => this.setState({ error: null }), 1_000);
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  private timer: ReturnType<typeof setTimeout> | undefined;

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (messageOf(error) !== SIGNED_OUT) throw error;
    return <Splash />;
  }
}

export function Splash() {
  return (
    <main className="flex min-h-dvh items-center justify-center" aria-busy="true">
      <h1 className="sr-only">Loading Orbit</h1>
      <OrbitMark className="animate-pulse-soft" />
    </main>
  );
}

/**
 * Shows its children to a signed-in person only. This is for convenience: the
 * server checks the session again on every call.
 */
export function SignedIn({
  children,
  onboarded = false,
}: {
  children: ReactNode;
  /** Also send people who have not finished the setup steps to them. */
  onboarded?: boolean;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const router = useRouter();
  const pathname = usePathname();
  const actions = useAuthActions();
  // Take the screens down first: they can't load anything once signed out.
  const [leaving, setLeaving] = useState(false);
  const signOut = useCallback(() => setLeaving(true), []);
  useEffect(() => {
    if (leaving) void actions.signOut().finally(() => setLeaving(false));
  }, [actions, leaving]);

  const needsSetup = onboarded && me ? !me.onboarded : false;

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace(
        pathname === "/home" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(pathname)}`,
      );
    } else if (me === null) {
      // The account was deleted, here or on another device.
      setLeaving(true);
    } else if (needsSetup) {
      router.replace("/welcome");
    }
  }, [isAuthenticated, isLoading, me, needsSetup, pathname, router]);

  if (leaving || !isAuthenticated || !me || needsSetup) return <Splash />;
  return (
    <SessionBoundary>
      <MeContext.Provider value={{ me, signOut }}>{children}</MeContext.Provider>
    </SessionBoundary>
  );
}

function useAccount() {
  const context = useContext(MeContext);
  if (!context) throw new Error("This must be used inside SignedIn.");
  return context;
}

export const useMe = (): Me => useAccount().me;
export const useSignOut = () => useAccount().signOut;

/** Keeps signed-in people off the sign-in pages. */
export function SignedOut({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated) router.replace(nextPath());
  }, [isAuthenticated, router]);

  if (isLoading || isAuthenticated) return <Splash />;
  return children;
}

/** Only a path on this site: `?next=` must not become an open redirect. */
export function nextPath(search = window.location.search): string {
  const next = new URLSearchParams(search).get("next") ?? "/home";
  return /^\/[a-z-]*(\/[a-z-]+)*$/.test(next) ? next : "/home";
}
