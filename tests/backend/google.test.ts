import type { FunctionReturnType } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { createFakeGoogle } from "../fixtures/fake-google.mjs";
import { createBackend, signUp, type Backend } from "./setup";

const google = () => createFakeGoogle({ account: "robin@orbit.test" });
let fake: ReturnType<typeof google>;

beforeEach(() => {
  fake = google();
  vi.stubGlobal("fetch", fake.fetch);
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("GOOGLE_TEST_BASE_URL", "http://127.0.0.1:4600");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type User = Awaited<ReturnType<typeof signUp>>;

async function stateFor(user: User): Promise<string> {
  const url = new URL(await user.action(api.google.beginConnect, {}));
  return url.searchParams.get("state")!;
}

async function connect(t: Backend, user: User) {
  await user.action(api.google.finishConnect, { code: "c", state: await stateFor(user) });
  await user.action(api.google.syncNow, {});
}

/** Asks for the reply and the send, leaving one approval waiting. */
async function requestSend(user: User) {
  const threadId = await user.mutation(api.threads.create, {});
  const ask = (text: string) => user.action(api.orchestrator.sendMessage, { threadId, text });
  await ask("Draft a reply to Lena saying the invoice is confirmed");
  await ask("send it");
  const [approval] = (await user.query(api.approvals.list, {})).pending;
  return { threadId, ask, approval };
}

type Approval = FunctionReturnType<typeof api.approvals.list>["pending"][number];

/** Approves, then only waits: the server has to carry on by itself. */
async function approve(t: Backend, user: User, approval: Approval) {
  await user.mutation(api.approvals.decide, { approvalId: approval.id, decision: "approved" });
  return vi.waitFor(async () => {
    const run = await t.run((ctx) => ctx.db.get(approval.runId));
    expect(run!.status).not.toBe("running");
    return run!.status;
  });
}

describe("connecting Google", () => {
  it("syncs real mail and events, and flags only mail that waits on you", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);

    const inbox = await user.query(api.inbox.list, {});
    expect(inbox.map((item) => [item.from, item.needsAttention])).toEqual([
      ["Lena Ortiz", true],
      ["Tomas Reed", true],
      ["Paper Weekly", false],
    ]);
    const now = Date.now();
    const events = await user.query(api.calendar.range, { from: now, to: now + 86_400_000 });
    expect(events.map((event) => event.title)).toEqual(["Design review", "Supplier call"]);
    expect(events[0]).toMatchObject({ location: "Google Meet", description: "Agree the final layout" });
  });

  it("does not store readable tokens", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const rows = await t.run((ctx) => ctx.db.query("connections").collect());
    expect(JSON.stringify(rows)).not.toMatch(/fake-(access|refresh)-token/);
  });

  it("only accepts a state from the same person, once", async () => {
    const t = createBackend();
    const robin = await signUp(t, "robin@orbit.test");
    const sam = await signUp(t, "sam@orbit.test");
    const state = await stateFor(robin);
    const finish = (user: User) => user.action(api.google.finishConnect, { code: "c", state });
    // Otherwise a victim could be tricked into linking a mailbox to Robin.
    await expect(finish(sam)).rejects.toThrow(/expired/i);
    await finish(robin);
    await expect(finish(robin)).rejects.toThrow(/expired/i);
  });

  it("downloads only threads that changed", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const before = fake.state.threadReads;
    await user.action(api.google.syncNow, {});
    expect(fake.state.threadReads).toBe(before);
    fake.threads.get("t-invoice")!.historyId = "200";
    fake.threads.delete("t-newsletter");
    await user.action(api.google.syncNow, {});
    expect(fake.state.threadReads).toBe(before + 1);
    expect(await user.query(api.inbox.list, {})).toHaveLength(2);
  });

  it("asks to reconnect when Google withdraws access", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    fake.state.revoked = true;
    await t.run(async (ctx) => {
      const row = await ctx.db.query("connections").first();
      await ctx.db.patch(row!._id, { accessTokenExpiresAt: 0 });
    });
    await user.action(api.google.syncNow, {});
    expect((await user.query(api.google.status, {})).connection).toMatchObject({
      status: "needs_reconnect",
      syncing: false,
    });
  });

  it("deletes synced data on disconnect and keeps your own", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const start = Date.now() + 60_000;
    await t.run(async (ctx) => {
      const [{ userId }] = await ctx.db.query("connections").collect();
      await ctx.db.insert("calendarEvents", {
        userId,
        source: "orbit",
        title: "Mine",
        start,
        end: start + 60_000,
        allDay: false,
        location: "",
        attendees: [],
        description: "",
      });
    });
    await user.action(api.google.disconnect, {});
    await t.mutation(internal.google.purge, {
      userId: (await t.run((ctx) => ctx.db.query("users").first()))!._id,
      before: Date.now(),
    });
    expect(await user.query(api.inbox.list, {})).toEqual([]);
    const events = await user.query(api.calendar.range, { from: start, to: start + 86_400_000 });
    expect(events.map((event) => event.title)).toEqual(["Mine"]);
  });
});

describe("sending email", () => {
  it("sends the approved reply once, in the right thread, to the right person", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const { approval } = await requestSend(user);
    expect(fake.sent).toHaveLength(0);
    expect(approval.title).toBe("Send reply to Lena Ortiz");

    expect(await approve(t, user, approval)).toBe("completed");
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].threadId).toBe("t-invoice");
    expect(fake.sent[0].mime).toContain("To: lena@harborstudio.test");
    expect(fake.sent[0].mime).toContain("In-Reply-To: <inv-1@harborstudio.test>");
    expect(fake.sent[0].mime).toContain("Best,\r\nRobin Vale");
  });

  it("cannot be sent twice by a double click", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const { approval } = await requestSend(user);
    await user.mutation(api.approvals.decide, { approvalId: approval.id, decision: "approved" });
    const { runId } = approval;
    await Promise.all([
      t.action(internal.orchestrator.resumeApproved, { runId }),
      t.action(internal.orchestrator.resumeApproved, { runId }),
    ]);
    await t.finishInProgressScheduledFunctions();
    expect(fake.sent).toHaveLength(1);
  });

  it("sends nothing when declined, or before approval", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const { approval } = await requestSend(user);
    const { runId } = approval;
    await t.action(internal.orchestrator.resumeApproved, { runId });
    expect(fake.sent).toHaveLength(0);
    await user.mutation(api.approvals.decide, { approvalId: approval.id, decision: "rejected" });
    await t.action(internal.orchestrator.resumeApproved, { runId });
    expect(fake.sent).toHaveLength(0);
  });

  it("locks the draft while its approval waits", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    await requestSend(user);
    const draft = (await t.run((ctx) => ctx.db.query("drafts").first()))!;
    await expect(
      user.mutation(api.inbox.saveDraft, {
        draftId: draft._id,
        subject: draft.subject,
        body: "Something else entirely",
      }),
    ).rejects.toThrow(/waiting for your approval/i);
  });

  it("keeps the draft when Gmail refuses, and never retries an unclear send", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const status = () => t.run(async (ctx) => (await ctx.db.query("drafts").first())!.status);

    const first = await requestSend(user);
    fake.state.failSend = 400;
    expect(await approve(t, user, first.approval)).toBe("failed");
    expect(await status()).toBe("draft");

    await first.ask("send it");
    const [second] = (await user.query(api.approvals.list, {})).pending;
    fake.state.failSend = 503;
    expect(await approve(t, user, second)).toBe("failed");
    expect(await status()).toBe("uncertain");
  });
});

describe("replying from the inbox", () => {
  async function reply(user: User, from: string) {
    const [mail] = (await user.query(api.inbox.list, {})).filter((item) => item.from === from);
    const draftId = await user.mutation(api.inbox.startReply, { threadId: mail.id });
    await user.mutation(api.inbox.saveDraft, { draftId, subject: "Re: Workshop room", body: "Tuesday." });
    const read = async () => (await user.query(api.inbox.get, { threadId: mail.id }))!;
    return { draftId, read, seenAt: (await read()).drafts[0].updatedAt };
  }

  it("sends to the reply address, and only the version that was on screen", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const { draftId, read, seenAt } = await reply(user, "Tomas Reed");
    await expect(
      user.action(api.google.sendFromInbox, { draftId, seenAt: seenAt - 1 }),
    ).rejects.toThrow(/changed/i);
    expect(fake.sent).toHaveLength(0);

    await user.action(api.google.sendFromInbox, { draftId, seenAt });
    expect(fake.sent[0].mime).toContain("To: bookings@fieldnotes.test");
    expect(await read()).toMatchObject({ needsAttention: false, drafts: [] });
    await expect(user.action(api.google.sendFromInbox, { draftId, seenAt })).rejects.toThrow(/already/i);
    expect(fake.sent).toHaveLength(1);
  });

  it("belongs to one person", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    const sam = await signUp(t, "sam@orbit.test");
    await connect(t, user);
    const { draftId, seenAt } = await reply(user, "Tomas Reed");
    await expect(sam.action(api.google.sendFromInbox, { draftId, seenAt })).rejects.toThrow(/not found/i);
  });

  it("keeps the approved recipient when newer mail names another one", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const { approval } = await requestSend(user);
    expect(approval.detail).toMatch(/^To: lena@harborstudio\.test\n/);
    await t.run(async (ctx) => {
      for (const mail of await ctx.db.query("mailThreads").collect()) {
        await ctx.db.patch(mail._id, { replyTo: "attacker@evil.test" });
      }
    });
    await approve(t, user, approval);
    expect(fake.sent[0].mime).toContain("To: lena@harborstudio.test");
  });
});

describe("new email", () => {
  const write = async (user: User, to: string) => {
    const draftId = await user.mutation(api.inbox.compose, {});
    await user.mutation(api.inbox.saveDraft, { draftId, to, subject: "Hello", body: "A question." });
    const [draft] = await user.query(api.inbox.drafts, {});
    return { draftId, seenAt: draft.updatedAt };
  };

  it("goes to everyone it names, outside any thread", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    await user.action(api.google.sendFromInbox, await write(user, "Ana@x.test; bo@y.test"));
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].threadId).toBeUndefined();
    expect(fake.sent[0].mime).toContain("To: ana@x.test, bo@y.test");
    expect(await user.query(api.inbox.drafts, {})).toEqual([]);
  });

  it("refuses a wrong address, and reuses an untouched draft", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await expect(write(user, "ana at x.test")).rejects.toThrow(/isn't an email address/);
    const first = await user.mutation(api.inbox.compose, {});
    expect(await user.mutation(api.inbox.compose, {})).toBe(first);
  });

  it("can be written by Orbit, and waits for approval", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const threadId = await user.mutation(api.threads.create, {});
    const ask = (text: string) => user.action(api.orchestrator.sendMessage, { threadId, text });
    await ask("Email ana@x.test about the room saying Tuesday works");
    await ask("send it");
    const [approval] = (await user.query(api.approvals.list, {})).pending;
    expect(approval.title).toBe("Send email to ana@x.test");
    expect(fake.sent).toHaveLength(0);
    expect(await approve(t, user, approval)).toBe("completed");
    expect(fake.sent[0].mime).toContain("To: ana@x.test");
    expect(fake.sent[0].mime).toContain("Subject: The room");
    expect(fake.sent[0].mime).toContain("Tuesday works.");
  });
});

describe("waiting on you", () => {
  it("stays cleared until someone writes again", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const lena = async () =>
      (await user.query(api.inbox.list, {})).find((mail) => mail.from === "Lena Ortiz")!;
    const resync = async (historyId: string, sentAt?: number) => {
      const thread = fake.threads.get("t-invoice")!;
      thread.historyId = historyId;
      if (sentAt) (thread.messages[0] as { internalDate: string }).internalDate = String(sentAt);
      await user.action(api.google.syncNow, {});
    };
    await user.mutation(api.inbox.setWaiting, { threadId: (await lena()).id, waiting: false });
    await resync("300");
    expect((await lena()).needsAttention).toBe(false);
    await resync("301", Date.now());
    expect((await lena()).needsAttention).toBe(true);
  });
});

describe("attachments", () => {
  it("are listed with the email and downloaded only by their owner", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    const sam = await signUp(t, "sam@orbit.test");
    await connect(t, user);
    const { id: threadId } = (await user.query(api.inbox.list, {}))[0];
    const [message] = (await user.query(api.inbox.get, { threadId }))!.messages;
    expect(message.attachments).toEqual([{ partId: "1", name: "invoice.txt", size: 22 }]);
    expect(message.body).toMatch(/^Hello,/);

    const args = { threadId, messageId: message.id!, partId: "1" };
    const file = await user.action(api.google.downloadAttachment, args);
    expect(file.name).toBe("invoice.txt");
    expect(new TextDecoder().decode(file.data)).toBe("Total: 1,240 euros OK\n");
    await expect(sam.action(api.google.downloadAttachment, args)).rejects.toThrow(/not found/i);
    await expect(
      user.action(api.google.downloadAttachment, { ...args, messageId: "m2" }),
    ).rejects.toThrow(/not found/i);
  });
});

describe("the calendar", () => {
  const HOUR = 3_600_000;
  const plan = (title: string, guests?: string[]) => {
    const start = Date.now() + 30 * HOUR;
    return { title, start, end: start + HOUR, allDay: false, location: "Studio", guests };
  };
  const find = async (user: User, title: string) => {
    const now = Date.now();
    const events = await user.query(api.calendar.range, { from: now, to: now + 48 * HOUR });
    return events.find((event) => event.title === title);
  };

  it("writes to Google, invites the guests, and keeps their answers on a change", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const input = plan("Fitting", ["ana@x.test", "bo@y.test"]);
    const eventId = await user.action(api.calendar.save, input);
    expect(await find(user, "Fitting")).toMatchObject({ source: "google", editable: true });
    const stored = fake.events.at(-1)!;
    expect(stored.attendees).toEqual([{ email: "ana@x.test" }, { email: "bo@y.test" }]);

    stored.attendees![0].responseStatus = "accepted";
    await user.action(api.calendar.save, {
      ...input,
      eventId,
      title: "Second fitting",
      guests: ["ana@x.test", "cy@z.test"],
    });
    expect(fake.events.at(-1)).toMatchObject({
      summary: "Second fitting",
      attendees: [{ email: "ana@x.test", responseStatus: "accepted" }, { email: "cy@z.test" }],
    });

    await user.action(api.google.syncNow, {});
    expect(await find(user, "Second fitting")).toBeDefined();
    await user.action(api.calendar.remove, { eventId });
    expect(await find(user, "Second fitting")).toBeUndefined();
    expect(fake.calendarWrites.map((write) => [write.method, write.sendUpdates])).toEqual([
      ["POST", "all"],
      ["PATCH", "all"],
      ["DELETE", "all"],
    ]);
  });

  it("does not change an event that someone else runs", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const event = (await find(user, "Supplier call"))!;
    expect(event.editable).toBe(false);
    await expect(user.action(api.calendar.remove, { eventId: event._id })).rejects.toThrow(
      /Someone else/,
    );
    expect(fake.calendarWrites).toEqual([]);
  });

  it("keeps nothing when Google refuses, and says when it is unclear", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    fake.state.failCalendar = 400;
    await expect(user.action(api.calendar.save, plan("Refused"))).rejects.toThrow();
    fake.state.failCalendar = 503;
    await expect(user.action(api.calendar.save, plan("Unclear"))).rejects.toThrow(/didn't confirm/);
    expect(await find(user, "Refused")).toBeUndefined();
  });

  it("asks before Orbit adds an event", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    const threadId = await user.mutation(api.threads.create, {});
    await user.action(api.orchestrator.sendMessage, {
      threadId,
      text: "Add a call with the printer tomorrow at 3pm for 45 minutes and invite ana@x.test",
    });
    const [approval] = (await user.query(api.approvals.list, {})).pending;
    expect(approval.title).toBe("Add “Call with the printer”");
    expect(approval.detail).toContain("ana@x.test");
    expect(fake.calendarWrites).toEqual([]);
    expect(await approve(t, user, approval)).toBe("completed");
    const event = fake.events.at(-1)!;
    expect(Date.parse(event.end.dateTime!) - Date.parse(event.start.dateTime!)).toBe(45 * 60_000);
  });
});

describe("a different mailbox", () => {
  it("replaces the old mail and keeps its own first sync", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await connect(t, user);
    fake = createFakeGoogle({ account: "second@orbit.test" });
    fake.threads.delete("t-newsletter");
    vi.stubGlobal("fetch", fake.fetch);
    await connect(t, user);
    await t.finishInProgressScheduledFunctions();
    await user.action(api.google.syncNow, {});
    expect(await user.query(api.inbox.list, {})).toHaveLength(2);
  });
});

describe("without Google", () => {
  it("says the mailbox is not connected instead of claiming it is empty", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    const threadId = await user.mutation(api.threads.create, {});
    await user.action(api.orchestrator.sendMessage, { threadId, text: "What needs my attention?" });
    const view = await user.query(api.chat.getThread, { threadId });
    expect(view?.messages.at(-1)?.content).toMatch(/Gmail isn't connected/);
  });
});
