"use client";

import { useAction } from "convex/react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { useMe } from "./auth-gate";
import { buttonVariants } from "./ui/button";
import { Card } from "./ui/card";
import { Notice } from "./ui/field";

/** Google sends the browser back here with a one-time code. */
export function GoogleCallback() {
  const params = useSearchParams();
  const code = params.get("code");
  const state = params.get("state");
  const finish = useAction(api.google.finishConnect);
  const router = useRouter();
  const back = useMe().onboarded ? "/settings" : "/welcome";
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The code works once, so a second effect run must not use it again.
    if (started.current) return;
    started.current = true;
    if (!code || !state) {
      setError("Google wasn't connected. You can try again whenever you like.");
      return;
    }
    finish({ code, state })
      .then(() => router.replace(back))
      .catch((cause) => setError(messageOf(cause, "Google wasn't connected. Try again.")));
  }, [back, code, finish, router, state]);

  return (
    <Card className="p-7">
      <h1 className="text-[28px] leading-9 font-light tracking-[-0.03em]">
        {error ? "Google isn't connected" : "Connecting Google"}
      </h1>
      {error ? (
        <>
          <Notice className="mt-4">{error}</Notice>
          <Link href={back} className={buttonVariants({ variant: "primary", className: "mt-5" })}>
            Go back
          </Link>
        </>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-muted">
          <Loader2 className="size-4 animate-spin" />
          This takes a moment.
        </p>
      )}
    </Card>
  );
}
