"use client";

import { useAction } from "convex/react";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { Button, type ButtonProps } from "./ui/button";

/** Sends the browser to Google's own consent screen. */
export function useConnectGoogle() {
  const begin = useAction(api.google.beginConnect);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setPending(true);
    setError(null);
    try {
      window.location.assign(await begin());
    } catch (cause) {
      setError(messageOf(cause, "Couldn't reach Google. Try again."));
      setPending(false);
    }
  };
  return { connect, pending, error };
}

export function ConnectGoogleButton({
  children = "Connect Google",
  ...props
}: Omit<ButtonProps, "onClick">) {
  const { connect, pending, error } = useConnectGoogle();
  return (
    <span className="inline-flex flex-col items-center gap-2">
      <Button {...props} onClick={() => void connect()} disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {children}
      </Button>
      {error && (
        <span role="alert" className="max-w-xs text-[13px] text-rose">
          {error}
        </span>
      )}
    </span>
  );
}
