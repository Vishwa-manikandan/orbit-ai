"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronsLeft,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageOf } from "@/lib/errors";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useThread } from "./thread-provider";

type Conversation = FunctionReturnType<typeof api.threads.list>[number];

const DAY = 24 * 60 * 60 * 1000;

function groupLabel(timestamp: number): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (timestamp >= today) return "Today";
  if (timestamp >= today - DAY) return "Yesterday";
  if (timestamp >= today - 7 * DAY) return "Previous 7 days";
  return "Older";
}

function groupConversations(items: Conversation[]): { label: string; items: Conversation[] }[] {
  const groups = new Map<string, Conversation[]>();
  for (const item of items) {
    const label = groupLabel(item.updatedAt);
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  return [...groups.entries()].map(([label, entries]) => ({ label, items: entries }));
}

export function ConversationList({ onNavigate = () => undefined }: { onNavigate?: () => void }) {
  const { threadId, selectThread, newThread } = useThread();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const [showArchived, setShowArchived] = useState(false);
  const [renamingId, setRenamingId] = useState<Id<"threads"> | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmingId, setConfirmingId] = useState<Id<"threads"> | null>(null);
  const [menuId, setMenuId] = useState<Id<"threads"> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const threads = useQuery(api.threads.list, {
    archived: showArchived,
    ...(deferredSearch ? { query: deferredSearch } : {}),
  });
  const archivedCount = useQuery(api.threads.archivedCount);

  const renameThread = useMutation(api.threads.rename);
  const archiveThread = useMutation(api.threads.archive);
  const deleteThread = useMutation(api.threads.remove);

  useEffect(() => {
    if (!menuId) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuId(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuId]);

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  }

  function openThread(id: Id<"threads">) {
    selectThread(id);
    onNavigate();
  }

  function startRename(conversation: Conversation) {
    setRenamingId(conversation.id);
    setRenameValue(conversation.title);
    setMenuId(null);
  }

  async function commitRename(id: Id<"threads">) {
    const title = renameValue.trim();
    setRenamingId(null);
    if (!title) return;
    await run(() => renameThread({ threadId: id, title }));
  }

  async function removeConversation(id: Id<"threads">) {
    setConfirmingId(null);
    setMenuId(null);
    await run(async () => {
      await deleteThread({ threadId: id });
      if (id === threadId) await newThread();
    });
  }

  const groups = threads ? groupConversations(threads) : [];

  return (
    <>
        <div className="px-3 pt-3">
          <label className="flex h-9 items-center gap-2 rounded-full border border-line bg-panel px-2.5 text-muted focus-within:border-amber/40">
            <Search className="size-3.5 shrink-0" strokeWidth={1.9} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              data-testid="sidebar-search"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-faint"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="rounded text-faint transition hover:text-text"
              >
                <X className="size-3.5" />
              </button>
            )}
          </label>
        </div>

      {actionError && (
        <p className="mx-3 mt-2 rounded-md border border-rose/25 bg-rose/10 px-2 py-1.5 text-xs text-rose">
          {actionError}
        </p>
      )}

        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-4 pb-1.5">
            <span className="mono-label">{showArchived ? "Archived" : "Conversations"}</span>
            {threads && <span className="text-xs text-faint">{threads.length}</span>}
          </div>

          <div
            className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2"
            data-testid="conversation-list"
          >
            {threads === undefined && (
              <div className="space-y-1 px-1">
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className="h-9 animate-pulse rounded-lg bg-hover" />
                ))}
              </div>
            )}

            {threads?.length === 0 && (
              <p className="px-2.5 py-3 text-[13px] leading-relaxed text-faint">
                {showArchived
                  ? "No archived conversations."
                  : deferredSearch
                    ? `No conversations match “${deferredSearch}”.`
                    : "No conversations yet. Start one to see it here."}
              </p>
            )}

            {groups.map((group) => (
              <section key={group.label} className="mb-1">
                <h2 className="px-2.5 pt-2 pb-1 text-xs font-medium text-faint">{group.label}</h2>
                <ul className="flex flex-col">
                  {group.items.map((conversation) => {
                    const active = conversation.id === threadId && !showArchived;
                    const renaming = renamingId === conversation.id;
                    const menuOpen = menuId === conversation.id;

                    return (
                      <li key={conversation.id} className="relative">
                        {renaming ? (
                          <div className="flex items-center gap-1 rounded-lg border border-amber/40 bg-panel-2 px-2 py-1">
                            <input
                              autoFocus
                              value={renameValue}
                              onChange={(event) => setRenameValue(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") void commitRename(conversation.id);
                                if (event.key === "Escape") setRenamingId(null);
                              }}
                              aria-label="Conversation title"
                              className="min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void commitRename(conversation.id)}
                              aria-label="Save title"
                              className="rounded p-0.5 text-mint transition hover:bg-hover"
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              aria-label="Cancel rename"
                              className="rounded p-0.5 text-faint transition hover:bg-hover"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className={cn(
                              "group flex items-center gap-1 rounded-lg pr-1 transition",
                              active ? "bg-hover" : "hover:bg-hover",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => openThread(conversation.id)}
                              aria-current={active ? "page" : undefined}
                              data-testid="conversation-item"
                              className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-lg px-2.5 py-2 text-left"
                            >
                              <span className="flex w-full items-center gap-2">
                                <span
                                  className={cn(
                                    "truncate text-[13px]",
                                    active ? "font-medium text-text" : "text-fog",
                                  )}
                                >
                                  {conversation.title}
                                </span>
                                <span className="ml-auto shrink-0 text-xs text-faint">
                                  {relativeTime(conversation.updatedAt)}
                                </span>
                              </span>
                              <span className="line-clamp-1 w-full text-xs text-faint">
                                {conversation.preview}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMenuId(menuOpen ? null : conversation.id)}
                              aria-label={`Actions for ${conversation.title}`}
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              data-testid="conversation-menu-button"
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-md text-faint transition hover:bg-panel-3 hover:text-text pointer-coarse:size-9",
                                !menuOpen &&
                                  "pointer-fine:opacity-0 pointer-fine:focus-visible:opacity-100 pointer-fine:group-hover:opacity-100",
                              )}
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          </div>
                        )}

                        {menuOpen && (
                          <>
                            <button
                              type="button"
                              aria-label="Dismiss menu"
                              className="fixed inset-0 z-10 cursor-default"
                              onClick={() => setMenuId(null)}
                            />
                            <div
                              role="menu"
                              aria-label={`Actions for ${conversation.title}`}
                              data-testid="conversation-menu"
                              className="popover absolute right-1 top-full z-20 mt-0.5 w-44 p-1"
                            >
                              {confirmingId === conversation.id ? (
                                <div className="px-2 py-1.5">
                                  <p className="text-[13px] leading-snug text-fog">
                                    Delete this conversation permanently?
                                  </p>
                                  <div className="mt-2 flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void removeConversation(conversation.id)}
                                      className="flex-1 rounded-md bg-rose px-2 py-1 text-xs font-medium text-white"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmingId(null);
                                        setMenuId(null);
                                      }}
                                      className="flex-1 rounded-md border border-line px-2 py-1 text-xs text-muted"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <MenuItem
                                    icon={Pencil}
                                    label="Rename"
                                    onClick={() => startRename(conversation)}
                                  />
                                  <MenuItem
                                    icon={showArchived ? ArchiveRestore : Archive}
                                    label={showArchived ? "Restore" : "Archive"}
                                    data-testid="archive-action"
                                    onClick={() => {
                                      setMenuId(null);
                                                                        void run(() =>
                                        archiveThread({
                                          threadId: conversation.id,
                                          archived: !showArchived,
                                        }),
                                      );
                                    }}
                                  />
                                  <MenuItem
                                    icon={Trash2}
                                    label="Delete"
                                    destructive
                                    onClick={() => setConfirmingId(conversation.id)}
                                  />
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          <div className="border-t border-line-soft px-3 py-2">
            <button
              type="button"
              onClick={() => {
                setShowArchived((current) => !current);
                setSearch("");
              }}
              data-testid="toggle-archived"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-muted transition hover:bg-hover hover:text-text"
            >
              {showArchived ? (
                <ChevronsLeft className="size-3.5" strokeWidth={1.9} />
              ) : (
                <Archive className="size-3.5" strokeWidth={1.9} />
              )}
              {showArchived ? "Back to conversations" : "Archived"}
              {!showArchived && Boolean(archivedCount) && (
                <span className="ml-auto text-xs text-faint">{archivedCount}</span>
              )}
            </button>
          </div>
        </div>
      
    </>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  destructive,
  ...rest
}: {
  icon: typeof Pencil;
  label: string;
  onClick: () => void;
  destructive?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition",
        destructive
          ? "text-rose hover:bg-rose/10"
          : "text-fog hover:bg-hover hover:text-text",
      )}
      {...rest}
    >
      <Icon className="size-3.5" strokeWidth={1.9} />
      {label}
    </button>
  );
}
