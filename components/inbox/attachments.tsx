"use client";

import { useAction } from "convex/react";
import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";
import { formatSize } from "@/lib/format";
import { saveFile } from "@/lib/save-file";
import { Notice } from "../ui/field";

type Attachment = { partId: string; name: string; size: number };

export function Attachments({
  threadId,
  messageId,
  files,
}: {
  threadId: Id<"mailThreads">;
  messageId: string;
  files: Attachment[];
}) {
  const download = useAction(api.google.downloadAttachment);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(partId: string) {
    setBusy(partId);
    setError(null);
    try {
      const file = await download({ threadId, messageId, partId });
      saveFile(file.name, file.data);
    } catch (cause) {
      setError(messageOf(cause, "The file couldn't be downloaded. Try again."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4">
      <ul className="flex flex-wrap gap-2" aria-label="Attachments">
        {files.map((file) => (
          <li key={file.partId} className="max-w-full">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void open(file.partId)}
              className="flex h-11 max-w-full items-center gap-2.5 rounded-2xl bg-panel-2 px-3.5 text-left text-sm transition-colors hover:bg-panel-3"
            >
              {busy === file.partId ? (
                <Loader2 className="size-4 shrink-0 animate-spin" />
              ) : (
                <Download className="size-4 shrink-0" />
              )}
              <span className="truncate">
                <span className="sr-only">Download </span>
                {file.name}
              </span>
              <span className="shrink-0 text-[13px] text-muted">{formatSize(file.size)}</span>
            </button>
          </li>
        ))}
      </ul>
      <Notice className="mt-2">{error}</Notice>
    </div>
  );
}
