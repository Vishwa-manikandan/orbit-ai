"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "./errors";

/** Records the decision. The server carries on from there by itself. */
export function useDecide(approval: { id: Id<"approvals"> }) {
  const decide = useMutation(api.approvals.decide);
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function submit(decision: "approved" | "rejected") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(decision);
    setError(null);
    try {
      await decide({ approvalId: approval.id, decision });
    } catch (cause) {
      setError(messageOf(cause, "That didn't go through. Reload to see where it stands."));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  return { submit, busy, error };
}
