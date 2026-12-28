import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { emailedLink, newEmail, PASSWORD, signUp, watchErrors } from "./helpers";

test("signs up, signs out, and signs back in to the page that was asked for", async ({ page }) => {
  const errors = watchErrors(page);
  const email = await signUp(page, { google: false });
  await expect(page.getByTestId("brief")).toHaveText(/Connect Gmail and Calendar/);
  await expect(page.getByTestId("tile-orange").getByRole("img")).toHaveAccessibleName(
    "No number yet",
  );

  await page.goto("/settings");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  await page.goto("/tasks");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Ftasks/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/don't match an account/);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Follow-ups" })).toBeVisible();

  // Reset the password from the emailed link, which signs in as well.
  await page.goto("/settings");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Forgot password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(emailedLink(email));
  await page.getByLabel("New password").fill("another long passphrase");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page.getByTestId("brief")).toBeVisible();

  // Take the data along.
  await page.goto("/tasks");
  await page.getByLabel("New follow-up").fill("Water the plants");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("heading", { name: "Water the plants" })).toBeVisible();
  await page.goto("/settings");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download" }).click(),
  ]);
  const data = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(data).toMatchObject({ account: { email }, followUps: [{ title: "Water the plants" }] });

  // Move to a new address.
  const moved = newEmail();
  await page.getByRole("button", { name: "Change email" }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel("New email").fill(moved);
  await card.getByLabel("Your password").fill("another long passphrase");
  await card.getByRole("button", { name: "Send the link" }).click();
  await expect(card.getByRole("status")).toContainText(moved);
  await page.goto(emailedLink(moved));
  await expect(page.getByRole("heading", { name: "Your email is changed" })).toBeVisible();

  // And leave for good.
  await page.goto("/settings");
  await expect(page.getByRole("definition").filter({ hasText: moved })).toBeVisible();
  await page.getByRole("button", { name: "Delete…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your password").fill("not the password");
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("That password isn't right.");
  await dialog.getByLabel("Your password").fill("another long passphrase");
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Email").fill(moved);
  await page.getByLabel("Password").fill("another long passphrase");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/don't match an account/);
  expect(errors).toEqual([]);
});

test("visitors see what Orbit is, and signed-out links ask for a sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what needs you today");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create your account");
});

test("explains a weak password and a broken link", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(newEmail());
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/too common/);

  await page.goto("/verify-email?code=not-a-real-code");
  await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign up again" })).toBeVisible();
});

test("the app cannot be framed by another site", async ({ request }) => {
  const headers = (await request.get("/sign-in")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
});
