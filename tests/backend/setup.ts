import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerEmail } from "@convex-dev/auth/components/email/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { register as registerRateLimiter } from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { api, internal } from "@/convex/_generated/api";
import schema from "@/convex/schema";

const modules = import.meta.glob("../../convex/**/*.{ts,js}");

export const PASSWORD = "a long enough passphrase";

export function createBackend() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerEmail(t);
  registerPassword(t);
  registerRateLimiter(t, "rateLimiter");
  return t;
}

export type Backend = ReturnType<typeof createBackend>;

export async function emailedCode(t: Backend, to: string): Promise<string> {
  const email = await t.query(internal.mailer.latest, { to });
  const link = email?.text.match(/https?:\/\/\S+/)?.[0];
  const code = link ? new URL(link).searchParams.get("code") : null;
  if (!code) throw new Error(`No emailed link for ${to}`);
  return code;
}

/** Signs up through the real flow: password, emailed link, session. */
export async function signUp(t: Backend, email: string, name = "Robin Vale") {
  const browser = t.withRequestMetadata({ ip: "203.0.113.7" });
  const started = await browser.mutation(api.auth.signUpWithEmailPassword, {
    email,
    password: PASSWORD,
  });
  if (!started.success) throw new Error(started.userError.error);
  const done = await browser.mutation(api.auth.completeSignUpWithEmailPassword, {
    emailCode: await emailedCode(t, email),
    browserSecret: started.browserSecret,
  });
  if (done.status !== "complete") throw new Error(done.userError.error);
  const user = browser.withIdentity(sessionIdentity(done.tokens));
  await user.mutation(api.users.updateProfile, { name, timeZone: "Europe/Berlin" });
  return user;
}
