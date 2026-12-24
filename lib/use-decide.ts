"use client";

import { useAction, useMutation } from "convex/react";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "./errors";

/** Approving records the decision, then lets the waiting run continue. */
export function useDecide(approval: { id: Id<"approvals">; runId: Id<"agentRuns"> }) {
  const decide = useMutation(api.approvals.decide);
  const resumeRun = useAction(api.orchestrator.resumeRun);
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
      if (decision === "approved") await resumeRun({ runId: approval.runId });
    } catch (cause) {
      setError(messageOf(cause, "That didn't go through. Reload to see where it stands."));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  return { submit, busy, error };
}
