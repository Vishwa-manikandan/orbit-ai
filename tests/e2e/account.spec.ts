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
  expect(errors).toEqual([]);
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
