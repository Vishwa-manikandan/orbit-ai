"use client";

import { OrbitMark } from "@/components/orbit-mark";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <OrbitMark />
      <h1 className="mt-5 text-[32px] font-light tracking-[-0.03em]">Something went wrong</h1>
      <p className="mt-1 text-[15px] text-muted">Your data is safe. Try loading this again.</p>
      <Button variant="primary" className="mt-5" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
