import { describe, expect, it } from "vitest";
import { base64UrlToUtf8, decryptSecret, encryptSecret } from "@/convex/lib/crypto";
import { toEventRecord } from "@/convex/lib/google/calendar";
import { googleConfig } from "@/convex/lib/google/client";
import { buildMessage, htmlToText, parseAddress, stripQuoted } from "@/convex/lib/google/gmail";
import { atHour, startOfDay, startOfWeek } from "@/convex/lib/time";

describe("mail parsing", () => {
  it("reads the common address forms", () => {
    expect(parseAddress('"Ortiz, Lena" <Lena@X.test>')).toEqual({
      name: "Ortiz, Lena",
      email: "lena@x.test",
    });
    expect(parseAddress("<a@b.test>")).toEqual({ name: "a@b.test", email: "a@b.test" });
    expect(parseAddress("a@b.test")).toEqual({ name: "a@b.test", email: "a@b.test" });
    expect(parseAddress("undisclosed").email).toBe("");
  });

  it("turns HTML into text without running or keeping markup", () => {
    expect(htmlToText("<style>x{}</style><p>Hi &amp; bye</p><script>bad()</script><p>&#8364;5</p>")).toBe(
      "Hi & bye\n€5",
    );
  });

  it("drops quoted history", () => {
    expect(stripQuoted("Yes.\n\nOn Mon, 1 Dec 2026 at 10:00, Lena <l@x.test> wrote:\n> old")).toBe("Yes.");
  });
});

describe("outgoing mail", () => {
  const reply = { from: "me@x.test", to: ["you@x.test"], messageId: "<1@x.test>", body: "Hi" };

  it("cannot be given extra headers through the subject", () => {
    const mime = base64UrlToUtf8(
      buildMessage({ ...reply, subject: "Hello\r\nBcc: attacker@evil.test" }),
    );
    expect(mime.split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/m);
  });

  it("refuses an address that is really two", () => {
    expect(() => buildMessage({ ...reply, to: ["a@x.test,b@evil.test"], subject: "x" })).toThrow();
  });

  it("encodes a long non-English subject into valid header words", () => {
    const subject = "Übergabe der Unterlagen für das nächste Gespräch 🚀 am Dienstag";
    const mime = base64UrlToUtf8(buildMessage({ ...reply, subject }));
    const header = mime.match(/^Subject: ([\s\S]*?)\r\n(?! )/m)![1];
    const words = header.split("\r\n ");
    expect(words.every((word) => word.length <= 75)).toBe(true);
    const decoded = words
      .map((word) => Buffer.from(word.slice(10, -2), "base64").toString("utf8"))
      .join("");
    expect(decoded).toBe(subject);
  });
});

describe("calendar parsing", () => {
  it("places an all-day event on the user's own day", () => {
    const event = toEventRecord(
      { id: "a", summary: "Holiday", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
      "Asia/Kolkata",
    );
    expect(event).toMatchObject({ allDay: true, start: Date.UTC(2026, 11, 24, 18, 30) });
  });
});

describe("time zones", () => {
  it("finds local midnight, across a clock change", () => {
    const zone = "Europe/Berlin";
    // Clocks went back on 25 October 2026, so this day has 25 hours.
    const day = Date.UTC(2026, 9, 25, 12);
    expect(startOfDay(day, zone)).toBe(Date.UTC(2026, 9, 24, 22));
    expect(atHour(day, 1, 0, zone)).toBe(Date.UTC(2026, 9, 25, 23));
    expect(startOfWeek(day, zone)).toBe(Date.UTC(2026, 9, 18, 22));
  });
});

describe("secrets", () => {
  const key = Buffer.alloc(32, 1).toString("base64");

  it("round-trips, and is bound to its user", async () => {
    const stored = await encryptSecret("token", key, "user-a");
    expect(await decryptSecret(stored, key, "user-a")).toBe("token");
    await expect(decryptSecret(stored, key, "user-b")).rejects.toThrow();
  });

  it("ignores a test endpoint that is not on this machine", () => {
    const config = googleConfig({
      GOOGLE_CLIENT_ID: "a",
      GOOGLE_CLIENT_SECRET: "b",
      TOKEN_ENCRYPTION_KEY: key,
      GOOGLE_TEST_BASE_URL: "https://evil.test",
    });
    expect(config?.endpoints.token).toBe("https://oauth2.googleapis.com/token");
  });
});
