import { expect, type Page } from "@playwright/test";
import { convex } from "./convex";

export const PASSWORD = "a long enough passphrase";

let count = 0;
export const newEmail = () => `person-${Date.now()}-${process.pid}-${(count += 1)}@orbit.test`;

/** Fails the test on anything the browser would log as an error. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      errors.push(`${page.url()}: ${message.text()}`);
    }
  });
  return errors;
}

export function emailedLink(to: string): string {
  const link = convex("run", "mailer:latest", JSON.stringify({ to })).match(
    /http:\/\/localhost:\d+\/[a-z-]+\?code=[\w-]+/,
  )?.[0];
  if (!link) throw new Error(`No link was emailed to ${to}`);
  return link;
}

/**
 * A new account through the real screens. The server allows 60 email lookups an
 * hour from one address, so each spec file signs up once and shares the account.
 */
export async function signUp(page: Page, { google = true } = {}): Promise<string> {
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  await page.goto(emailedLink(email));
  await page.getByLabel("Your name").fill("Mira Holt");
  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/Berlin");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: google ? "Connect Google" : "Skip for now" }).click();
  await page.getByRole("button", { name: "Open Orbit" }).click();
  await expect(page.getByTestId("brief")).toBeVisible();
  return email;
}

/** The main navigation: a rail on a desktop, a bottom bar on a phone. */
export async function openPage(page: Page, name: string) {
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
  if (!(await link.isVisible())) {
    await page.getByRole("button", { name: /^More/ }).click();
    await page.getByRole("dialog").getByRole("link", { name }).click();
  } else {
    await link.click();
  }
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export async function sendMessage(page: Page, text: string) {
  const box = page.getByLabel("Message Orbit");
  await expect(box).toBeEnabled();
  await box.fill(text);
  await box.press("Enter");
  await expect(page.getByTestId("chat-transcript").getByText(text, { exact: true })).toBeVisible();
}

/** Everything the stand-in for Gmail was asked to send. */
export async function sentMail(page: Page): Promise<{ threadId?: string; mime: string }[]> {
  return (await page.request.get("http://127.0.0.1:4600/__sent")).json();
}
