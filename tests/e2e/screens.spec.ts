import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { sendMessage, signUp, watchErrors } from "./helpers";

test.describe.configure({ mode: "serial" });

const routes = ["/home", "/chat", "/inbox", "/calendar", "/tasks", "/approvals", "/activity", "/settings"];

let page: Page;
let errors: string[];

test.beforeAll(async ({ browser }, info) => {
  const context = await browser.newContext({ ...info.project.use, reducedMotion: "reduce" });
  page = await context.newPage();
  errors = watchErrors(page);
  await signUp(page);
  await page.goto("/tasks");
  await page.getByLabel("New follow-up").fill("Renew the insurance");
  await page.getByRole("button", { name: "Add" }).click();
  await page.goto("/chat");
  await sendMessage(page, "Draft a reply to Lena saying the invoice is confirmed");
  await sendMessage(page, "send it");
  await expect(page.getByTestId("approval-card")).toBeVisible();
});

test.afterAll(async () => {
  await page.close();
});

async function check(route: string) {
  await page.goto(route);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(600);
  if (route === "/inbox") await page.getByRole("button", { name: /Invoice/ }).click();
  if (route === "/calendar") {
    await expect(page.getByRole("button", { name: /Design review/ })).toBeVisible();
  }

  const { violations } = await new AxeBuilder({ page }).analyze();
  const problems = violations.flatMap((item) =>
    item.nodes.map((node) => `${item.id}: ${node.html.slice(0, 160)} ${node.any[0]?.message ?? ""}`),
  );
  expect.soft(problems, route).toEqual([]);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(overflow, "no sideways scrolling").toBeLessThanOrEqual(0);
  if (process.env.SHOTS) {
    const theme = (await page.locator("html").getAttribute("data-theme")) ?? "light";
    const name = `${test.info().project.name}-${theme}-${route.slice(1)}`;
    await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  }
}

for (const theme of ["light", "dark"]) {
  test(`every screen is accessible and fits, ${theme}`, async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: theme === "light" ? "Light" : "Dark", exact: true }).click();
    for (const route of routes) await test.step(route, () => check(route));
    expect(errors).toEqual([]);
  });
}

test("the signed-out screens are accessible and fit", async ({ page: visitor }) => {
  for (const route of ["/", "/privacy", "/terms", "/sign-in", "/sign-up", "/forgot-password", "/nothing-here"]) {
    await visitor.goto(route);
    await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page: visitor }).analyze();
    expect.soft(violations.map((item) => item.id), route).toEqual([]);
    const overflow = await visitor.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect.soft(overflow, `${route} fits`).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) {
      const name = `${test.info().project.name}-light-public${route.replace("/", "-")}`;
      await visitor.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
    }
  }
});

test("the keyboard always shows where it is", async () => {
  await page.goto("/home");
  await expect(page.getByTestId("brief")).toBeVisible();
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => {
      const element = document.activeElement;
      return element && element !== document.body
        ? getComputedStyle(element).outlineStyle
        : "none, but on the page itself";
    });
    expect(outline).not.toBe("none");
  }
});
