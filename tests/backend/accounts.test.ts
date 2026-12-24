import { describe, expect, it } from "vitest";
import { api } from "@/convex/_generated/api";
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
    const eventId = await robin.mutation(api.calendar.create, {
      title: "Private",
      start: 1_000,
      end: 2_000,
    });

    expect((await sam.query(api.tasks.list, {})).open).toEqual([]);
    expect(await sam.query(api.threads.list, {})).toEqual([]);
    expect(await sam.query(api.chat.getThread, { threadId })).toBeNull();
    await expect(sam.mutation(api.tasks.setDone, { taskId, done: true })).rejects.toThrow(
      /not found/i,
    );
    await expect(sam.mutation(api.tasks.remove, { taskId })).rejects.toThrow(/not found/i);
    await expect(sam.mutation(api.threads.remove, { threadId })).rejects.toThrow(/not found/i);
    await expect(sam.mutation(api.calendar.remove, { eventId })).rejects.toThrow(/not found/i);
    await expect(
      sam.action(api.orchestrator.sendMessage, { threadId, text: "hello" }),
    ).rejects.toThrow(/not found/i);

    expect((await robin.query(api.tasks.list, {})).open).toHaveLength(1);
  });
});
