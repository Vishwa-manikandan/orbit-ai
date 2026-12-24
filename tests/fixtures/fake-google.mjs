/**
 * A local stand-in for Google's OAuth, Gmail, and Calendar endpoints. It keeps
 * the documented response shapes, so the real sync and send code runs unchanged.
 *
 *   node tests/fixtures/fake-google.mjs      # listens on :4600
 *
 * Unit tests call `createFakeGoogle().fetch` directly instead of a socket.
 */
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const HOUR = 3_600_000;
const b64url = (text) => Buffer.from(text, "utf8").toString("base64url");

const message = (id, headers, body, sentAt, labelIds, extra = {}) => ({
  id,
  internalDate: String(sentAt),
  labelIds,
  snippet: body.slice(0, 120).replace(/\n/g, " "),
  payload: {
    mimeType: "multipart/alternative",
    headers: Object.entries(headers).map(([name, value]) => ({ name, value })),
    parts: [
      { mimeType: "text/plain", body: { data: b64url(body) } },
      { mimeType: "text/html", body: { data: b64url(`<p>${body}</p>`) } },
    ],
    ...extra,
  },
});

export function createFakeGoogle({ now = Date.now(), account = "you@orbit.test" } = {}) {
  const threads = new Map(
    [
      {
        id: "t-invoice",
        historyId: "101",
        messages: [
          message(
            "m1",
            {
              From: '"Lena Ortiz" <lena@harborstudio.test>',
              To: `You <${account}>`,
              Subject: "Invoice for November",
              "Message-ID": "<inv-1@harborstudio.test>",
            },
            "Hello,\n\nCould you confirm the November invoice before Friday? The total is 1,240 euros.\n\nLena",
            now - 2 * HOUR,
            ["INBOX", "UNREAD", "IMPORTANT"],
          ),
        ],
      },
      {
        id: "t-workshop",
        historyId: "102",
        messages: [
          message(
            "m2",
            {
              From: "Tomas Reed <tomas@fieldnotes.test>",
              "Reply-To": "bookings@fieldnotes.test",
              To: account,
              Subject: "Workshop room",
              "Message-ID": "<room-1@fieldnotes.test>",
            },
            "Which day works for the workshop, Tuesday or Wednesday?\n\nTomas",
            now - 5 * HOUR,
            ["INBOX"],
          ),
        ],
      },
      {
        id: "t-newsletter",
        historyId: "103",
        messages: [
          message(
            "m3",
            {
              From: "Paper Weekly <hello@paperweekly.test>",
              To: account,
              Subject: "Five notebooks we liked",
              "List-Unsubscribe": "<https://paperweekly.test/u>",
            },
            "This week: five notebooks we liked.",
            now - 8 * HOUR,
            ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"],
          ),
        ],
      },
    ].map((thread) => [thread.id, thread]),
  );

  const at = (hours, minutes = 0) => new Date(now + hours * HOUR + minutes * 60_000).toISOString();
  const events = [
    {
      id: "e-review",
      summary: "Design review",
      start: { dateTime: at(1) },
      end: { dateTime: at(1, 45) },
      hangoutLink: "https://meet.test/abc",
      attendees: [
        { email: account, self: true, responseStatus: "accepted" },
        { email: "lena@harborstudio.test", displayName: "Lena Ortiz" },
      ],
      description: "<b>Agree</b> the final layout",
    },
    {
      id: "e-overlap",
      summary: "Supplier call",
      start: { dateTime: at(1, 30) },
      end: { dateTime: at(2) },
      location: "Room 4",
    },
    {
      id: "e-declined",
      summary: "Declined lunch",
      start: { dateTime: at(3) },
      end: { dateTime: at(4) },
      attendees: [{ email: account, self: true, responseStatus: "declined" }],
    },
  ];

  const sent = [];
  const state = { failSend: 0, revoked: false, tokenRequests: 0, threadReads: 0 };
  const scopes =
    "openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events.readonly";

  async function handle(method, url, readBody) {
    const { pathname, searchParams } = new URL(url);
    const json = (status, body) => ({ status, body });

    if (pathname === "/auth") {
      const back = new URL(searchParams.get("redirect_uri"));
      back.searchParams.set("code", "test-code");
      back.searchParams.set("state", searchParams.get("state"));
      return { status: 302, location: back.toString() };
    }
    if (pathname === "/token") {
      state.tokenRequests += 1;
      if (state.revoked) return json(400, { error: "invalid_grant" });
      const form = new URLSearchParams(await readBody());
      if (form.get("grant_type") === "authorization_code" && !form.get("code_verifier")) {
        return json(400, { error: "invalid_request" });
      }
      return json(200, {
        access_token: "fake-access-token",
        refresh_token: "fake-refresh-token",
        expires_in: 3600,
        scope: scopes,
      });
    }
    if (pathname === "/revoke") {
      return json(200, {});
    }
    if (pathname === "/gmail/v1/users/me/profile") return json(200, { emailAddress: account });
    if (pathname === "/gmail/v1/users/me/threads") {
      return json(200, {
        threads: [...threads.values()].map(({ id, historyId }) => ({ id, historyId })),
      });
    }
    if (pathname.startsWith("/gmail/v1/users/me/threads/")) {
      state.threadReads += 1;
      const thread = threads.get(pathname.split("/").pop());
      return thread ? json(200, thread) : json(404, { error: { message: "Not found" } });
    }
    if (method === "POST" && pathname === "/gmail/v1/users/me/messages/send") {
      if (state.failSend) return json(state.failSend, { error: { message: "Send refused" } });
      const { raw, threadId } = JSON.parse(await readBody());
      sent.push({ threadId, mime: Buffer.from(raw, "base64url").toString("utf8") });
      return json(200, { id: `sent-${sent.length}`, threadId });
    }
    if (pathname === "/calendar/v3/calendars/primary/events") return json(200, { items: events });
    if (pathname === "/__sent") return json(200, sent);
    return json(404, { error: { message: `No fake for ${pathname}` } });
  }

  return {
    sent,
    state,
    threads,
    events,
    handle,
    /** Drop-in for global fetch in unit tests. */
    fetch: async (url, init = {}) => {
      const result = await handle(init.method ?? "GET", String(url), async () => init.body ?? "");
      return new Response(JSON.stringify(result.body ?? {}), {
        status: result.status,
        headers: { "Content-Type": "application/json" },
      });
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.FAKE_GOOGLE_PORT ?? 4600);
  const google = createFakeGoogle();
  createServer(async (request, response) => {
    const readBody = async () => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      return Buffer.concat(chunks).toString("utf8");
    };
    const result = await google.handle(
      request.method,
      `http://127.0.0.1:${port}${request.url}`,
      readBody,
    );
    response.writeHead(result.status, {
      "Content-Type": "application/json",
      ...(result.location ? { Location: result.location } : {}),
    });
    response.end(JSON.stringify(result.body ?? {}));
  }).listen(port, "127.0.0.1", () => console.log(`Fake Google on http://127.0.0.1:${port}`));
}
