"use client";

import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";

type ThreadId = Id<"threads">;

type ThreadContextValue = {
  threadId: ThreadId | null;
  error: string | null;
  /** Opens the latest conversation if none is open yet. */
  openLatest: () => Promise<void>;
  selectThread: (id: ThreadId) => void;
  newThread: () => Promise<void>;
  /** Starts a new conversation with this request, from anywhere in the app. */
  ask: (text: string) => Promise<void>;
  /** The request `ask` left for this conversation. It can be taken once. */
  takePrompt: (id: ThreadId) => string | null;
};

const ThreadContext = createContext<ThreadContextValue | null>(null);

export function ThreadProvider({ children }: { children: ReactNode }) {
  const createThread = useMutation(api.threads.create);
  const latest = useMutation(api.threads.openLatest);
  const router = useRouter();
  const [threadId, setThreadId] = useState<ThreadId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prompt = useRef<{ id: ThreadId; text: string } | null>(null);
  const opening = useRef(false);

  const start = useCallback(
    async (text?: string) => {
      opening.current = true;
      setError(null);
      router.push("/chat");
      try {
        const id = await createThread();
        if (text) prompt.current = { id, text };
        setThreadId(id);
      } catch (cause) {
        setError(messageOf(cause, "Couldn't start a conversation. Try again."));
      } finally {
        opening.current = false;
      }
    },
    [createThread, router],
  );

  const openLatest = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    setError(null);
    try {
      const id = await latest();
      setThreadId((current) => current ?? id);
    } catch (cause) {
      setError(messageOf(cause, "Couldn't open your conversations. Try again."));
    } finally {
      opening.current = false;
    }
  }, [latest]);

  const value = useMemo<ThreadContextValue>(
    () => ({
      threadId,
      error,
      openLatest,
      selectThread: setThreadId,
      newThread: () => start(),
      ask: (text) => start(text),
      takePrompt: (id) => {
        if (prompt.current?.id !== id) return null;
        const { text } = prompt.current;
        prompt.current = null;
        return text;
      },
    }),
    [error, openLatest, start, threadId],
  );

  return <ThreadContext.Provider value={value}>{children}</ThreadContext.Provider>;
}

export function useThread() {
  const context = useContext(ThreadContext);
  if (!context) throw new Error("useThread must be used inside ThreadProvider.");
  return context;
}
