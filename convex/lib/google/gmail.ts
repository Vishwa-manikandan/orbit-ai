import { isEmailAddress } from "../email";
import { base64UrlToUtf8, utf8ToBase64Url } from "../crypto";

/** Pure translation between Gmail's API shapes and Orbit's. No I/O here. */

type Header = { name: string; value: string };
type Part = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Header[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: Part[];
};
export type GmailMessage = {
  id: string;
  internalDate?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: Part;
};
export type GmailThread = { id: string; historyId?: string; messages?: GmailMessage[] };

export type MailRecord = {
  externalId: string;
  historyId: string;
  from: string;
  fromEmail: string;
  /** Address a reply goes to: Reply-To when the sender set one. */
  replyTo: string;
  subject: string;
  snippet: string;
  unread: boolean;
  needsAttention: boolean;
  labels: string[];
  receivedAt: number;
  /** Threading headers for the reply. */
  lastMessageId?: string;
  references?: string;
  messages: {
    id: string;
    from: string;
    body: string;
    sentAt: number;
    attachments?: { partId: string; name: string; size: number }[];
  }[];
};

const MAX_MESSAGES = 10;
const MAX_BODY = 8_000;

function header(message: GmailMessage, name: string): string {
  return (
    message.payload?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())
      ?.value ?? ""
  );
}

export function parseAddress(value: string): { name: string; email: string } {
  const match = value.match(/^\s*(?:"?([^"<]*)"?\s*)?<([^<>\s]+@[^<>\s]+)>/);
  if (match) return { name: match[1]?.trim() || match[2], email: match[2].toLowerCase() };
  const bare = value.match(/[^\s<>,;"]+@[^\s<>,;"]+/)?.[0] ?? "";
  return { name: bare || value.trim() || "Unknown sender", email: bare.toLowerCase() };
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function fileParts(part: Part | undefined): Part[] {
  if (!part) return [];
  return [...(part.filename && part.partId ? [part] : []), ...(part.parts ?? []).flatMap(fileParts)];
}

/** Path separators and control characters have no place in a file name. */
function fileName(part: Part): string {
  return (part.filename ?? "").replace(/[\u0000-\u001f\u202a-\u202e/\\]+/g, "_").slice(0, 200) || "file";
}

export function findAttachment(message: GmailMessage, partId: string) {
  const part = fileParts(message.payload).find((item) => item.partId === partId);
  if (!part) return null;
  return {
    name: fileName(part),
    size: part.body?.size ?? 0,
    attachmentId: part.body?.attachmentId,
    data: part.body?.data,
  };
}

function findPart(part: Part | undefined, mimeType: string): string | null {
  if (!part) return null;
  if (part.mimeType === mimeType && part.body?.data && !part.filename) {
    return base64UrlToUtf8(part.body.data);
  }
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found !== null) return found;
  }
  return null;
}

/** Drops the quoted history a mail client appends; the thread already has it. */
export function stripQuoted(text: string): string {
  const cut = text.search(/^(On .{5,200}wrote:|-{2,} ?Original Message ?-{2,}|_{10,})\s*$/m);
  const body = cut > 0 ? text.slice(0, cut) : text;
  return body.replace(/\r\n/g, "\n").trim() || text.trim();
}

function messageBody(message: GmailMessage): string {
  const plain = findPart(message.payload, "text/plain");
  const html = plain ? null : findPart(message.payload, "text/html");
  const text = plain ?? (html ? htmlToText(html) : decodeEntities(message.snippet ?? ""));
  return stripQuoted(text).slice(0, MAX_BODY);
}

const BULK_LABELS = [
  "CATEGORY_PROMOTIONS",
  "CATEGORY_SOCIAL",
  "CATEGORY_UPDATES",
  "CATEGORY_FORUMS",
];

/**
 * "Waiting on you" is deliberately strict: a person wrote last, they wrote to
 * you directly, and it is not list or automated mail.
 */
function isWaitingOnYou(message: GmailMessage, fromEmail: string, account: string): boolean {
  const labels = message.labelIds ?? [];
  if (labels.includes("SENT") || fromEmail === account) return false;
  if (BULK_LABELS.some((label) => labels.includes(label))) return false;
  if (header(message, "List-Unsubscribe") || header(message, "List-Id")) return false;
  if (/^(no-?reply|do-?not-?reply|notifications?|mailer-daemon)\b/i.test(fromEmail)) return false;
  const auto = header(message, "Auto-Submitted").toLowerCase();
  if (auto && auto !== "no") return false;
  return header(message, "To").toLowerCase().includes(account);
}

const LABELS: Record<string, string> = {
  IMPORTANT: "Important",
  STARRED: "Starred",
  CATEGORY_PROMOTIONS: "Promotions",
  CATEGORY_SOCIAL: "Social",
  CATEGORY_UPDATES: "Updates",
  CATEGORY_FORUMS: "Forums",
};

export function toMailRecord(thread: GmailThread, accountEmail: string): MailRecord | null {
  const account = accountEmail.toLowerCase();
  const messages = (thread.messages ?? []).filter(
    (message) => !(message.labelIds ?? []).some((label) => label === "DRAFT" || label === "TRASH"),
  );
  const last = messages[messages.length - 1];
  if (!last) return null;

  // The conversation is named after the other person, even when you wrote last.
  const inbound = [...messages]
    .reverse()
    .find((message) => parseAddress(header(message, "From")).email !== account);
  const counterpart = inbound ?? last;
  const sender = inbound
    ? parseAddress(header(inbound, "From"))
    : parseAddress(header(last, "To"));
  const replyTo = inbound ? parseAddress(header(inbound, "Reply-To")).email : "";
  const labelIds = [...new Set(messages.flatMap((message) => message.labelIds ?? []))];

  return {
    externalId: thread.id,
    historyId: thread.historyId ?? "",
    from: sender.name,
    fromEmail: sender.email,
    replyTo: replyTo || sender.email,
    subject: header(messages[0], "Subject") || "(no subject)",
    snippet: decodeEntities(last.snippet ?? "").slice(0, 300),
    unread: labelIds.includes("UNREAD"),
    needsAttention: isWaitingOnYou(last, parseAddress(header(last, "From")).email, account),
    labels: labelIds.flatMap((label) => (LABELS[label] ? [LABELS[label]] : [])),
    receivedAt: Number(last.internalDate ?? 0),
    lastMessageId: header(counterpart, "Message-ID") || undefined,
    references: header(counterpart, "References") || undefined,
    messages: messages.slice(-MAX_MESSAGES).map((message) => {
      const files = fileParts(message.payload).slice(0, 20);
      return {
        id: message.id,
        from: parseAddress(header(message, "From")).name,
        body: messageBody(message),
        sentAt: Number(message.internalDate ?? 0),
        ...(files.length
          ? {
              attachments: files.map((part) => ({
                partId: part.partId!,
                name: fileName(part),
                size: part.body?.size ?? 0,
              })),
            }
          : {}),
      };
    }),
  };
}

/** A header value can never add a line, so it can never add another header. */
function headerSafe(value: string): string {
  return value.replace(/[\r\n\0]+/g, " ").trim();
}

function encodeHeader(value: string): string {
  const safe = headerSafe(value);
  if (/^[\x20-\x7e]*$/.test(safe)) return safe;
  // RFC 2047 words are limited to 75 characters; split on code points.
  const words: string[] = [];
  let chunk = "";
  for (const char of safe) {
    if (new TextEncoder().encode(chunk + char).length > 42) {
      words.push(chunk);
      chunk = "";
    }
    chunk += char;
  }
  words.push(chunk);
  const base64 = (text: string) => {
    const encoded = utf8ToBase64Url(text).replace(/-/g, "+").replace(/_/g, "/");
    return encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
  };
  return words.map((word) => `=?UTF-8?B?${base64(word)}?=`).join("\r\n ");
}

export function buildMessage(input: {
  from: string;
  to: string[];
  subject: string;
  body: string;
  messageId: string;
  inReplyTo?: string;
  references?: string;
}): string {
  if (input.to.length === 0 || !input.to.every(isEmailAddress)) {
    throw new Error("The recipient address is not valid, so nothing was sent.");
  }
  const lines = [
    `From: ${headerSafe(input.from)}`,
    `To: ${input.to.join(", ")}`,
    `Subject: ${encodeHeader(input.subject)}`,
    `Message-ID: ${headerSafe(input.messageId)}`,
    ...(input.inReplyTo
      ? [
          `In-Reply-To: ${headerSafe(input.inReplyTo)}`,
          `References: ${headerSafe(`${input.references ?? ""} ${input.inReplyTo}`)}`,
        ]
      : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    input.body.replace(/\r?\n/g, "\r\n"),
  ];
  return utf8ToBase64Url(lines.join("\r\n"));
}
