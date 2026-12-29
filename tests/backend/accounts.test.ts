import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { createBackend, emailedCode, PASSWORD, signUp } from "./setup";

describe("accounts", () => {
  it("does not sign anyone in before the emailed link is opened", async () => {
    const t = createBackend();
    const browser = t.withRequestMetadata({ ip: "203.0.113.7" });
    const email = "new@orbit.test";
    await browser.mutation(api.auth.signUpWithEmailPassword, { email, password: PASSWORD });

    const early = await browser.mutation(api.auth.signInWithEmailPassword, {
      email,
      password: PASSWORD,
    });
    expect(early).toMatchObject({ status: "error" });

    // The link alone is not enough: it must be opened in the browser that asked.
    const stolen = await browser.mutation(api.auth.completeSignUpWithEmailPassword, {
      emailCode: await emailedCode(t, email),
      browserSecret: "someone-else",
    });
    expect(stolen).toMatchObject({ status: "error" });
  });

  it("signs in with the right password only", async () => {
    const t = createBackend();
    await signUp(t, "robin@orbit.test");
    const browser = t.withRequestMetadata({ ip: "203.0.113.7" });
    const attempt = (password: string) =>
      browser.mutation(api.auth.signInWithEmailPassword, { email: "robin@orbit.test", password });
    expect(await attempt("the wrong passphrase")).toMatchObject({
      status: "error",
      userError: { error: "INVALID_CREDENTIALS" },
    });
    expect(await attempt(PASSWORD)).toMatchObject({ status: "complete" });
  });

  it("starts every account empty, with no sample data", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    expect(await user.query(api.inbox.list, {})).toEqual([]);
    expect(await user.query(api.tasks.list, {})).toEqual({ open: [], done: [] });
    const home = await user.query(api.home.overview, { now: Date.now() });
    expect(home).toMatchObject({ name: "Robin Vale", google: null, events: [] });
  });

  it("refuses every public function without a session", async () => {
    const t = createBackend();
    const now = Date.now();
    expect(await t.query(api.users.me, {})).toBeNull();
    const page = { numItems: 10, cursor: null };
    const calls = [
      () => t.query(api.home.overview, { now }),
      () => t.query(api.threads.list, {}),
      () => t.query(api.tasks.list, {}),
      () => t.query(api.inbox.list, {}),
      () => t.query(api.calendar.range, { from: now, to: now + 1 }),
      () => t.query(api.approvals.list, {}),
      () => t.query(api.activity.list, {}),
      () => t.query(api.runtime.status, {}),
      () => t.query(api.google.status, {}),
      () => t.query(api.inbox.drafts, {}),
      () => t.query(api.account.exportProfile, {}),
      () => t.query(api.account.exportPage, { table: "tasks", paginationOpts: page }),
      () => t.action(api.account.deleteAccount, { password: PASSWORD }),
      () => t.action(api.calendar.save, { title: "x", start: 1, end: 2, allDay: false, location: "" }),
      () => t.mutation(api.inbox.compose, {}),
      () => t.mutation(api.threads.create, {}),
      () => t.mutation(api.tasks.create, { title: "x" }),
      () => t.action(api.google.beginConnect, {}),
      () => t.action(api.google.disconnect, {}),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow(/sign in/i);
  });
});

describe("isolation between accounts", () => {
  it("hides and protects one person's data from another", async () => {
    const t = createBackend();
    const robin = await signUp(t, "robin@orbit.test");
    const sam = await signUp(t, "sam@orbit.test", "Sam Okafor");

    const taskId = await robin.mutation(api.tasks.create, { title: "Private" });
    const threadId = await robin.mutation(api.threads.create, {});
    const eventId = await robin.action(api.calendar.save, {
      title: "Private",
      start: 1_000,
      end: 2_000,
      allDay: false,
      location: "",
    });
    const draftId = await robin.mutation(api.inbox.compose, {});

    expect((await sam.query(api.tasks.list, {})).open).toEqual([]);
    expect(await sam.query(api.threads.list, {})).toEqual([]);
    expect(await sam.query(api.chat.getThread, { threadId })).toBeNull();
    await expect(sam.mutation(api.tasks.setDone, { taskId, done: true })).rejects.toThrow(
      /not found/i,
    );
    await expect(sam.mutation(api.tasks.remove, { taskId })).rejects.toThrow(/not found/i);
    await expect(sam.mutation(api.threads.remove, { threadId })).rejects.toThrow(/not found/i);
    await expect(sam.action(api.calendar.remove, { eventId })).rejects.toThrow(/not found/i);
    await expect(
      sam.action(api.calendar.save, {
        eventId,
        title: "Mine now",
        start: 1_000,
        end: 2_000,
        allDay: false,
        location: "",
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      sam.mutation(api.inbox.saveDraft, { draftId, to: "", subject: "", body: "x" }),
    ).rejects.toThrow(/not found/i);
    await expect(
      sam.query(api.account.exportMessages, {
        threadId,
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      sam.action(api.orchestrator.sendMessage, { threadId, text: "hello" }),
    ).rejects.toThrow(/not found/i);

    expect((await robin.query(api.tasks.list, {})).open).toHaveLength(1);
  });
});

describe("leaving", () => {
  afterEach(() => vi.useRealTimers());

  it("exports what is stored, without the keys to the mailbox", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    await user.mutation(api.tasks.create, { title: "Water the plants" });
    await t.run(async (ctx) => {
      const [{ _id: userId }] = await ctx.db.query("users").collect();
      await ctx.db.insert("connections", {
        userId,
        email: "robin@gmail.test",
        refreshToken: "secret-refresh",
        accessToken: "secret-access",
        accessTokenExpiresAt: 0,
        status: "active",
        connectedAt: 5,
      });
    });
    const profile = await user.query(api.account.exportProfile, {});
    expect(profile).toMatchObject({
      email: "robin@orbit.test",
      name: "Robin Vale",
      google: { email: "robin@gmail.test", connectedAt: 5 },
    });
    expect(JSON.stringify(profile)).not.toContain("secret");
    const tasks = await user.query(api.account.exportPage, {
      table: "tasks",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(tasks).toMatchObject({ isDone: true, rows: [{ title: "Water the plants" }] });
  });

  it("deletes the account and everything in it, and nobody else's", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const t = createBackend();
    const robin = await signUp(t, "robin@orbit.test");
    const sam = await signUp(t, "sam@orbit.test", "Sam Okafor");
    for (const user of [robin, sam]) {
      await user.mutation(api.tasks.create, { title: "Water the plants" });
      const threadId = await user.mutation(api.threads.create, {});
      await user.action(api.orchestrator.sendMessage, { threadId, text: "Show my follow-ups" });
      await user.mutation(api.inbox.compose, {});
    }

    expect(await robin.action(api.account.deleteAccount, { password: "not the password" })).toMatch(
      /password isn't right/i,
    );
    expect((await robin.query(api.tasks.list, {})).open).toHaveLength(1);

    await robin.action(api.account.deleteAccount, { password: PASSWORD });
    // At once: the old session is useless, even before anything is swept up.
    expect(await robin.query(api.users.me, {})).toBeNull();
    await expect(robin.query(api.tasks.list, {})).rejects.toThrow(/sign in/i);
    await expect(robin.action(api.google.syncNow, {})).rejects.toThrow();
    const browser = t.withRequestMetadata({ ip: "203.0.113.7" });
    expect(
      await browser.mutation(api.auth.signInWithEmailPassword, {
        email: "robin@orbit.test",
        password: PASSWORD,
      }),
    ).toMatchObject({ status: "error" });

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => ({
      users: (await ctx.db.query("users").collect()).map((user) => user.name),
      threads: (await ctx.db.query("threads").collect()).length,
      runs: (await ctx.db.query("agentRuns").collect()).length,
      executions: (await ctx.db.query("executions").collect()).length,
      messages: (await ctx.db.query("messages").collect()).length,
      tasks: (await ctx.db.query("tasks").collect()).length,
      drafts: (await ctx.db.query("drafts").collect()).length,
      audits: new Set((await ctx.db.query("auditEvents").collect()).map((row) => row.userId)).size,
    }));
    expect(left).toEqual({
      users: ["Sam Okafor"],
      threads: 1,
      runs: 1,
      executions: 1,
      messages: 2,
      tasks: 1,
      drafts: 1,
      audits: 1,
    });

    // The address is free again.
    const again = await signUp(t, "robin@orbit.test");
    expect((await again.query(api.tasks.list, {})).open).toEqual([]);
  });

  it("moves the account to a new address once its link is opened", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    const started = await user.mutation(api.auth.startChangeEmail, {
      currentPassword: PASSWORD,
      newEmail: "new@orbit.test",
    });
    if (!started.success) throw new Error(started.userError.error);
    expect((await user.query(api.users.me, {}))?.email).toBe("robin@orbit.test");
    await user.mutation(api.auth.completeChangeEmail, {
      emailCode: await emailedCode(t, "new@orbit.test"),
      browserSecret: started.browserSecret,
    });
    expect((await user.query(api.users.me, {}))?.email).toBe("new@orbit.test");
  });
});

describe("interrupted work", () => {
  it("frees the conversation and never sends again by itself", async () => {
    const t = createBackend();
    const user = await signUp(t, "robin@orbit.test");
    const threadId = await user.mutation(api.threads.create, {});
    const old = Date.now() - 60 * 60_000;
    await t.run(async (ctx) => {
      const [{ _id: userId }] = await ctx.db.query("users").collect();
      const run = {
        userId,
        threadId,
        prompt: "Send it",
        status: "running" as const,
        provider: "rules",
        plan: [],
        nextStep: 0,
        createdAt: old,
      };
      await ctx.db.insert("agentRuns", run);
      // Asked an hour ago, approved just now: still alive.
      await ctx.db.insert("agentRuns", { ...run, resumedAt: Date.now() });
      await ctx.db.insert("drafts", {
        userId,
        to: "ana@x.test",
        subject: "Hi",
        body: "Hi",
        status: "sending",
        sendingAt: old,
        createdAt: old,
        updatedAt: old,
      });
    });
    await t.mutation(internal.cleanup.settleInterrupted, {});
    const after = await t.run(async (ctx) => ({
      runs: (await ctx.db.query("agentRuns").collect()).map((run) => run.status),
      drafts: (await ctx.db.query("drafts").collect()).map((draft) => draft.status),
    }));
    expect(after).toEqual({ runs: ["failed", "running"], drafts: ["uncertain"] });
  });
});
