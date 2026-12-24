import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { SignedIn } from "@/components/auth-gate";
import { ThreadProvider } from "@/components/thread-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SignedIn onboarded>
      <ThreadProvider>
        <AppShell>{children}</AppShell>
      </ThreadProvider>
    </SignedIn>
  );
}
