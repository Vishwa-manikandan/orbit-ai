import { expect, test, type Page } from "@playwright/test";
import { openPage, sendMessage, sentMail, signUp, watchErrors } from "./helpers";

test.describe.configure({ mode: "serial" });

let page: Page;
let errors: string[];
// Both projects share one stand-in for Gmail, so each looks for its own words.
let words: string;

test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage(info.project.use);
  errors = watchErrors(page);
  words = `from ${info.project.name} ${Date.now()}`;
  await signUp(page);
});

test.afterAll(async () => {
  await page.close();
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const sentWith = async (text: string) =>
  (await sentMail(page)).filter((mail) => mail.mime.includes(text));

test("the home screen shows what is really in the account", async () => {
  await expect(page.getByTestId("brief")).toHaveText(/^Two emails need you today\./);
  await expect(page.getByTestId("tile-orange").getByRole("img")).toHaveAccessibleName("2");
  await expect(page.getByTestId("tile-green").getByRole("img")).toHaveAccessibleName("0");
  await expect(page.getByText("Nothing waiting")).toBeVisible();
});

test("follow-ups can be added, edited, finished and deleted", async () => {
  await openPage(page, "Follow-ups");
  const add = async (title: string) => {
    await page.getByLabel("New follow-up").fill(title);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  };
  await add("Send the outline");
  await add("Book a room");
  await page.getByRole("button", { name: "Edit Book a room" }).click();
  await page.getByLabel("What").fill("Book the big room");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("checkbox", { name: "Send the outline" }).click();
  await expect(page.getByRole("checkbox", { name: "Send the outline" })).toBeChecked();

  await page.getByRole("button", { name: "Delete Book the big room" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Book the big room" })).toBeHidden();
  await add("Call the printer");
});

test("events are saved to Google, changed and deleted", async ({}, info) => {
  // Both projects share one stand-in for Google Calendar too.
  const title = `Studio day ${info.project.name}`;
  const dialog = page.getByRole("dialog");
  await openPage(page, "Calendar");
  await page.getByRole("button", { name: "Next week" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("To", { exact: true }).fill("08:00");
  await dialog.getByRole("button", { name: "Add event" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(/end after it starts/);
  await dialog.getByLabel("To", { exact: true }).fill("10:30");
  await dialog.getByLabel("Guests, optional").fill("ana@x.test");
  await dialog.getByRole("button", { name: "Add event" }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(dialog).toContainText("9:00 AM to 10:30 AM");
  await expect(dialog).toContainText("ana@x.test");

  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Title").fill(`${title} moved`);
  await dialog.getByLabel("All day").check();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: new RegExp(`${title} moved`) }).click();
  await expect(dialog).toContainText("all day");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete event" }).click();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeHidden();
});

test("Orbit adds an event only after approval", async ({}, info) => {
  const title = `Call with ${info.project.name}`;
  await openPage(page, "Chat");
  await sendMessage(page, `Add a ${title} tomorrow at 3pm for 45 minutes`);
  const card = page.getByTestId("approval-card");
  await expect(card).toContainText(`Add “${title}”`);
  await card.getByRole("button", { name: "Approve and add" }).click();
  await expect(page.getByTestId("chat-transcript")).toContainText("to your Google Calendar");
});

test("a reply Orbit drafts is sent only after approval, once", async () => {
  await openPage(page, "Chat");
  await sendMessage(page, "What needs my attention?");
  await expect(page.getByTestId("chat-transcript")).toContainText("Lena Ortiz");
  await sendMessage(page, `Draft a reply to Lena saying confirmed ${words}`);
  await sendMessage(page, "send it");
  await expect(page.getByTestId("approval-card").last()).toContainText("To: lena@harborstudio.test");
  expect(await sentWith(words)).toHaveLength(0);

  // The same request is waiting on the home screen.
  await page.goto("/home");
  await expect(page.getByTestId("brief")).toHaveText(/^One approval and two emails need you/);
  await page.getByRole("button", { name: "Approve", exact: true }).dblclick();
  await expect(page.getByTestId("brief")).toHaveText(/^One email needs you today\./);
  expect(await sentWith(words)).toHaveLength(1);
});

test("a declined reply is not sent", async () => {
  await openPage(page, "Chat");
  await sendMessage(page, `Draft a reply to Tomas saying declined ${words}`);
  await sendMessage(page, "send it");
  await openPage(page, "Approvals");
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Nothing waiting")).toBeVisible();
  expect(await sentWith(`eclined ${words}`)).toHaveLength(0);
});

test("a reply can be edited and sent from the inbox", async () => {
  await openPage(page, "Inbox");
  await page.getByRole("button", { name: /Workshop room/ }).click();
  await page.getByLabel("Your reply").fill(`Wednesday ${words}`);
  await page.getByRole("button", { name: "Send…" }).click();
  await expect(page.getByRole("dialog")).toContainText("bookings@fieldnotes.test");
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(page.getByText("Your reply was sent.")).toBeVisible();
  const [mail] = await sentWith(`Wednesday ${words}`);
  expect(mail.threadId).toBe("t-workshop");
});

test("a new email is saved while you write, and sent when you say so", async () => {
  await openPage(page, "Inbox");
  await page.getByRole("button", { name: "New email" }).click();
  await page.getByLabel("To", { exact: true }).fill("ana@x.test, bo@y.test");
  await page.getByLabel("Subject").fill("A new start");
  await page.getByLabel("Your email").fill(`Hello ${words}`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: /^Drafts/ }).click();
  await page.getByRole("button", { name: /A new start/ }).click();
  await expect(page.getByLabel("Your email")).toHaveValue(`Hello ${words}`);
  await page.getByRole("button", { name: "Send…" }).click();
  await expect(page.getByRole("dialog")).toContainText("ana@x.test, bo@y.test");
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(page.getByText("Your email was sent", { exact: true })).toBeVisible();
  const [mail] = await sentWith(`Hello ${words}`);
  expect(mail.mime).toContain("To: ana@x.test, bo@y.test");
});

test("attachments download, and an email can be marked as done", async () => {
  await page.goto("/inbox");
  await page.getByRole("button", { name: /Invoice for November/ }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Download invoice\.txt/ }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("invoice.txt");

  await page.getByRole("button", { name: "I still need to answer" }).click();
  await expect(page.getByRole("button", { name: "No answer needed" })).toBeVisible();
  await page.getByRole("button", { name: "No answer needed" }).click();
  await expect(page.getByRole("button", { name: "I still need to answer" })).toBeVisible();
});

test("the ask bar starts a conversation from anywhere", async () => {
  await openPage(page, "Calendar");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Your request").fill("Show my open follow-ups");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-transcript")).toContainText("Call the printer");
});

test("conversations can be renamed, searched, archived and deleted", async ({}, info) => {
  await openPage(page, "Chat");
  if (info.project.name === "phone") {
    await page.getByRole("button", { name: "Open conversations" }).click();
  }
  // Phones open the list in a dialog; the desktop copy stays in the page, hidden.
  const area = info.project.name === "phone" ? page.getByRole("dialog") : page.getByRole("main");
  const list = area.getByTestId("conversation-list");
  const menu = async (item: string) => {
    await area.getByTestId("conversation-menu-button").first().click();
    await area.getByRole("menuitem", { name: item }).click();
  };
  await menu("Rename");
  await area.getByLabel("Conversation title").fill("My list");
  await page.keyboard.press("Enter");
  await expect(list).toContainText("My list");
  await area.getByLabel("Search conversations").fill("printer");
  await expect(list.getByTestId("conversation-item")).toHaveCount(1);
  await menu("Archive");
  await expect(list).toContainText("No conversations match");
  await area.getByTestId("toggle-archived").click();
  await menu("Delete");
  await area.getByTestId("conversation-menu").getByRole("button", { name: "Delete" }).click();
  await expect(list).toContainText("No archived conversations");
});

test("activity records what happened", async () => {
  await page.goto("/activity");
  await page.getByTestId("run-row").first().click();
  await expect(page.getByRole("region", { name: "History" })).toContainText("You approved");
  await expect(page.getByRole("region", { name: "History" })).toContainText("You declined");
});

test("disconnecting Google removes its data", async () => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect Google" })).toBeVisible();
  await openPage(page, "Inbox");
  await expect(page.getByText("Connect Gmail to see your email here")).toBeVisible();
});
