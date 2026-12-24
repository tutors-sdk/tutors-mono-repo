import { test, expect, type Locator, type Page } from "@playwright/test";
import { course, seedEnrolledLocks, signInAs } from "./support";

// Proves tests/bdd/features/ui/content-locks.feature: one test per scenario, titled and tagged to match.

const simple = "/topic/reference-course/topic-01-typical";
const cardFor = (page: Page, title: string) => page.locator(".resource-card").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const filterOf = (card: Locator) => card.evaluate(el => getComputedStyle(el).filter);

async function openCourseAsStudent(page: Page, locked: string[], showLocked = false) {
  await page.goto(course);
  await expect(cardFor(page, "Sidebar")).toBeVisible();
  await signInAs(page, "student");
  await seedEnrolledLocks(page, locked, showLocked);
}

test("Locked resource is hidden from a student's cards", { tag: "@rule-0052" }, async ({ page }) => {
  await openCourseAsStudent(page, [simple]);
  await expect(cardFor(page, "Simple")).toHaveCount(0);
  await expect(cardFor(page, "Sidebar")).toBeVisible();
});

test("Locked resource is left out of the course tree", { tag: "@rule-0052" }, async ({ page }) => {
  await openCourseAsStudent(page, [simple]);
  await page.getByRole("button", { name: "Open course tree", exact: true }).first().click();
  const tree = page.getByRole("dialog", { name: "Course Tree", exact: true });
  await expect(tree.getByRole("link", { name: "Sidebar", exact: true })).toBeVisible();
  await expect(tree.getByRole("link", { name: "Simple", exact: true })).toHaveCount(0);
});

test("Locked resource is left out of search results", { tag: "@rule-0052" }, async ({ page }) => {
  // "breadcrumbs" appears only in a talk inside the Simple topic.
  await openCourseAsStudent(page, [simple]);
  await page.locator('[data-tour="search"]').click();
  const dialog = page.getByRole("dialog", { name: "Search this course" });
  await dialog.getByRole("combobox").fill("breadcrumbs");
  await expect(dialog.getByText("No resources match your search.")).toBeVisible();
  await expect(dialog.getByRole("option")).toHaveCount(0);
  await dialog.getByRole("link", { name: /Open full search/ }).click();
  await expect(page).toHaveURL(/\/search\/reference-course\?q=breadcrumbs/);
  await expect(page.locator(".search-results .resource-card")).toHaveCount(0);
  // A lecturer sees locked content, so their search finds it.
  await signInAs(page, "lecturer");
  await page.locator('[data-tour="search"]').click();
  await dialog.getByRole("combobox").fill("breadcrumbs");
  await expect(dialog.getByRole("option")).toHaveCount(1);
});

test("Locked resource is left out of the LLM export", { tag: "@rule-0052" }, async ({ page }) => {
  await openCourseAsStudent(page, [simple]);
  await page.locator(".shell-navigation").getByRole("link", { name: /version of this course for LLMs/ }).click();
  await expect(page.getByText("sidebar-llms.txt")).toBeVisible();
  await expect(page.getByText("simple-llms.txt")).toHaveCount(0);
});

test("Unlocked card opens for a student", { tag: "@rule-0052" }, async ({ page }) => {
  await openCourseAsStudent(page, []);
  const card = cardFor(page, "Simple");
  await expect(card).not.toHaveAttribute("data-locked", "true");
  await expect(card.locator(".resource-link")).toHaveAttribute("href", simple);
  expect(await filterOf(card)).toBe("none");
});

test("Locking greys the card out and Unlock restores it", { tag: "@rule-0053" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await expect(cardFor(page, "Simple")).toBeVisible();
  await signInAs(page, "lecturer");
  await page.locator(".shell-navigation").getByRole("button", { name: "Open Educator Control" }).click();
  const panel = page.getByRole("dialog", { name: "Educator Control" });
  await panel.getByRole("tab", { name: "Content Locks" }).click();
  const savedLock = page.waitForResponse(response => response.url().endsWith("/api/courses/reference-course/locks") && response.request().method() === "PUT");
  await panel.locator(".info-row").filter({ has: page.getByText("Simple", { exact: true }) }).locator('[data-part="control"]').click();
  expect((await savedLock).status()).toBe(200);
  await page.keyboard.press("Escape");
  const card = cardFor(page, "Simple");
  await expect(card).toHaveAttribute("data-locked", "true");
  expect(await filterOf(card)).toContain("grayscale(1)");
  const unlock = card.getByRole("button", { name: "Unlock Simple" });
  await expect(unlock).toBeVisible();
  const savedUnlock = page.waitForResponse(response => response.url().endsWith("/api/courses/reference-course/locks") && response.request().method() === "PUT");
  await unlock.click();
  expect((await savedUnlock).status()).toBe(200);
  await expect(card).not.toHaveAttribute("data-locked", "true");
  expect(await filterOf(card)).toBe("none");
});

test("Locked card is greyed out for a student", { tag: "@rule-0054" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await expect(cardFor(page, "Simple")).toBeVisible();
  // The lecturer locks Simple and turns the setting on in Educator Control ...
  await signInAs(page, "lecturer");
  await seedEnrolledLocks(page, [simple]);
  await page.locator(".shell-navigation").getByRole("button", { name: "Open Educator Control" }).click();
  const panel = page.getByRole("dialog", { name: "Educator Control" });
  await panel.getByRole("tab", { name: "Content Locks" }).click();
  const savedSetting = page.waitForResponse(response => response.url().endsWith("/api/courses/reference-course/locks") && response.request().method() === "PUT");
  await panel.locator(".lock-setting [data-part=\"control\"]").click();
  expect((await savedSetting).status()).toBe(200);
  await page.keyboard.press("Escape");
  // ... and a student then sees it greyed out rather than hidden.
  await signInAs(page, "student");
  expect((await page.request.put("/api/courses/reference-course/locks", {
    data: { loRoute: "@settings/show-locked", locked: false }
  })).status()).toBe(403);
  const card = cardFor(page, "Simple");
  await expect(card).toHaveAttribute("data-locked", "true");
  await expect(card).toContainText("Locked");
  await expect(card.locator("a")).toHaveCount(0);
  expect(await filterOf(card)).toContain("grayscale(1)");
  await expect(card.getByRole("button", { name: /Unlock/ })).toHaveCount(0);
});

test("Without the setting a locked card stays hidden", { tag: "@rule-0054" }, async ({ page }) => {
  await openCourseAsStudent(page, [simple], false);
  await expect(cardFor(page, "Simple")).toHaveCount(0);
  await expect(page.locator('[data-locked="true"]')).toHaveCount(0);
});

const contentLocksPanel = async (page: Page) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await expect(cardFor(page, "Simple")).toBeVisible();
  await signInAs(page, "lecturer");
  await page.locator(".shell-navigation").getByRole("button", { name: "Open Educator Control" }).click();
  const panel = page.getByRole("dialog", { name: "Educator Control" });
  await panel.getByRole("tab", { name: "Content Locks" }).click();
  return panel;
};
const rowFor = (panel: Locator, title: string) => panel.locator(".info-row").filter({ has: panel.page().getByText(title, { exact: true }) });

/** Schedules Simple for 5 July 2027 at 09:00 UTC in Educator Control and returns its row. */
async function scheduleSimple(page: Page): Promise<Locator> {
  await page.clock.setFixedTime(new Date("2027-06-01T12:00:00Z"));
  const row = rowFor(await contentLocksPanel(page), "Simple");
  await row.getByRole("button", { name: "Schedule: Simple" }).click();
  await row.getByLabel("Release date and time (UTC)").fill("2027-07-05T09:00");
  const saved = page.waitForResponse(response => response.url().endsWith("/api/courses/reference-course/locks") && response.request().method() === "PUT");
  await row.getByRole("button", { name: "Schedule release" }).click();
  expect((await saved).request().postDataJSON()).toEqual({ loRoute: simple, locked: true, releaseAt: "2027-07-05T09:00:00.000Z" });
  expect((await saved).status()).toBe(200);
  return row;
}

test.describe("with the computer set to New York time", () => {
  test.use({ timezoneId: "America/New_York" });

  test("The release form converts UTC to the lecturer's time", { tag: "@rule-0963" }, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-06-01T12:00:00Z"));
    const row = rowFor(await contentLocksPanel(page), "Simple");
    await row.getByRole("button", { name: "Schedule: Simple" }).click();
    await row.getByLabel("Release date and time (UTC)").fill("2027-07-05T09:00");
    await expect(row).toContainText("Your time (America/New_York): Mon, Jul 5, 2027, 05:00");
  });
});

test("No release form until the lecturer asks for one", { tag: "@rule-0963" }, async ({ page }) => {
  const panel = await contentLocksPanel(page);
  await expect(rowFor(panel, "Simple").getByRole("button", { name: "Schedule: Simple" })).toBeVisible();
  await expect(panel.getByLabel("Release date and time (UTC)")).toHaveCount(0);
});

test("A release time in the past is refused", { tag: "@rule-0964" }, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-06-01T12:00:00Z"));
  const row = rowFor(await contentLocksPanel(page), "Simple");
  await row.getByRole("button", { name: "Schedule: Simple" }).click();
  await row.getByLabel("Release date and time (UTC)").fill("2027-06-01T11:59");
  await row.getByRole("button", { name: "Schedule release" }).click();
  await expect(row.getByRole("alert")).toHaveText("That time has already passed in UTC. Choose a later one.");
  await expect(row.getByRole("checkbox")).not.toBeChecked();
});

test("A scheduled topic says when it opens", { tag: "@rule-0965" }, async ({ page }) => {
  const row = await scheduleSimple(page);
  await expect(row.locator("time")).toHaveText("Mon, Jul 5, 2027, 09:00 UTC");
  await expect(row.getByRole("checkbox")).toBeChecked();
  await row.getByRole("button", { name: "Change: Simple" }).click();
  await expect(row.getByLabel("Release date and time (UTC)")).toHaveValue("2027-07-05T09:00");
});

test("Removing the schedule keeps the topic locked", { tag: "@rule-0965" }, async ({ page }) => {
  const row = await scheduleSimple(page);
  await row.getByRole("button", { name: "Remove schedule: Simple" }).click();
  await expect(row.locator("time")).toHaveCount(0);
  await expect(row.getByRole("checkbox")).toBeChecked();
});
