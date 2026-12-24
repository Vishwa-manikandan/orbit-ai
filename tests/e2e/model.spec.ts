import { expect, test } from "@playwright/test";
import { setEnv, unsetEnv } from "./convex";
import { sendMessage, signUp, watchErrors } from "./helpers";

const settings = {
  OPENAI_API_KEY: "test-key",
  OPENAI_MODEL: "test-model",
  OPENAI_BASE_URL: "http://127.0.0.1:4599/v1",
};

test.beforeAll(() => setEnv(settings));
test.afterAll(() => unsetEnv(...Object.keys(settings)));

test("a language model reads the results of its tools before it answers", async ({ page }) => {
  const errors = watchErrors(page);
  await signUp(page);
  await page.goto("/chat");
  await sendMessage(page, "What does the workshop email want?");
  // The scripted model learns the name only from the search result.
  await expect(page.getByTestId("chat-transcript")).toContainText(
    "Tomas Reed wants to know which day suits you.",
  );
  await sendMessage(page, "Draft a reply");
  await expect(page.getByTestId("run-suggestions").getByRole("button")).toHaveCount(2);
  await page.goto("/settings");
  await expect(page.getByText("test-model")).toBeVisible();
  expect(errors).toEqual([]);
});
