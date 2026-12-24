import type { ReactNode } from "react";
import { SignedIn } from "@/components/auth-gate";
import { OrbitMark } from "@/components/orbit-mark";

export default function SetupLayout({ children }: { children: ReactNode }) {
  return (
    <SignedIn>
      <div className="flex min-h-dvh p-3 sm:p-5">
        <main className="flex w-full flex-col rounded-[28px] border-2 border-edge bg-shell p-4 sm:p-6">
          <div className="flex items-center gap-3">
            <OrbitMark />
            <span className="text-lg font-medium tracking-tight">Orbit</span>
          </div>
          <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-8">
            {children}
          </div>
        </main>
      </div>
    </SignedIn>
  );
}
