import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { openSecondScreen, serveSecondScreenCourse, SECOND_SCREEN_COURSE as id } from "./support";

// Proves tests/bdd/features/ui/second-screen.feature: one test per scenario, titled and tagged to match.

const unit = (number: number) => `${id}/topic-01/unit-${number}`;
const flexboxTalk = `/talk/${unit(1)}/talk-1`;
const gridTalk = `/talk/${unit(2)}/talk-1`;
const slidesOf = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** Moves within the reader, as a link does, so the main window keeps its place in the pair. */
const visit = async (page: Page, route: string) => {
  await page.locator(`a[href="${route}"]`).first().click();
  await page.waitForURL(`**${route}`);
};
const barOf = (page: Page) => page.getByRole("toolbar", { name: "Second screen", exact: true });
const serve = (context: BrowserContext) => serveSecondScreenCourse(context);

test("The browser blocks the second window", { tag: "@rule-0985" }, async ({ page, context }) => {
  await serve(context);
  await page.addInitScript(() => { window.open = () => null; });
  await page.goto(`/lab/${unit(1)}/book-a`);
  await page.getByRole("button", { name: "Open on second screen", exact: true }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Your browser stopped the second window from opening." });
  await expect(alert.getByRole("link", { name: "Open in a new tab", exact: true })).toHaveAttribute("href", flexboxTalk);
});

test("A Marp talk opens on the slide in its address", { tag: "@rule-0988" }, async ({ page, context }) => {
  await serve(context);
  await page.goto(`${flexboxTalk}#slide-3`);
  await expect(slidesOf(page, "Flexbox slides")).toContainText("3 of 4");
  await page.evaluate(() => { location.hash = "#slide-9"; });
  await expect(slidesOf(page, "Flexbox slides")).toContainText("4 of 4");
});

test("A PDF talk opens on the slide in its address", { tag: "@rule-0988" }, async ({ page, context }) => {
  await serve(context);
  await page.goto(`${gridTalk}#slide-2`);
  await expect(slidesOf(page, "Grid slides")).toContainText("2 of 3");
  await expect(page.getByRole("combobox", { name: "PDF reader" })).toHaveValue("mozilla");
  await page.evaluate(() => { location.hash = "#slide-9"; });
  await expect(slidesOf(page, "Grid slides")).toContainText("3 of 3");
});

test("The second screen follows the lab and offers the rest of the topic", { tag: "@rule-0993" }, async ({ page, context }) => {
  await serve(context);
  await page.goto(`/lab/${unit(1)}/book-a`);
  const second = await openSecondScreen(page);
  await expect(second).toHaveURL(new RegExp(`${flexboxTalk}$`));
  await expect(barOf(second)).toContainText("Flexbox slides");
  await expect(second.getByRole("navigation")).toHaveCount(0);
  await expect(second.getByRole("button", { name: "Open on second screen" })).toHaveCount(0);
  await expect(slidesOf(second, "Flexbox slides")).toContainText("1 of 4");

  await visit(page, `/lab/${unit(1)}/book-a/Axes`);
  await expect(second).toHaveURL(new RegExp(`${flexboxTalk}#slide-3$`));
  await expect(slidesOf(second, "Flexbox slides")).toContainText("3 of 4");

  const keep = barOf(second).getByRole("button", { name: "Keep this page", exact: true });
  await visit(page, `/topic/${id}/topic-01`);
  await visit(page, `/lab/${unit(2)}/book-b`);
  await expect(second).toHaveURL(new RegExp(`${gridTalk}$`));
  await expect(barOf(second)).toContainText("Grid slides");
  await keep.click();
  await expect(keep).toHaveAttribute("aria-pressed", "true");
  await visit(page, `/topic/${id}/topic-01`);
  await visit(page, `/lab/${unit(3)}/book-c`);
  // Time for a move that should not come.
  await second.waitForTimeout(500);
  await expect(second).toHaveURL(new RegExp(`${gridTalk}$`));
  await keep.click();
  await expect(second).toHaveURL(new RegExp(`/second-screen/${unit(3)}/book-c$`));
  await expect(second.locator("#main-content .reader-content").getByRole("link")).toHaveText(["Flexbox slides", "Grid slides", "Cheat sheet"]);

  await barOf(second).getByText("Choose what to show", { exact: true }).click();
  await barOf(second).getByRole("link", { name: "Cheat sheet", exact: true }).click();
  await expect(second).toHaveURL(/note-1$/);
  await expect(second.getByText("Every property on one page.")).toBeVisible();
});

test("The course navigation returns when the main window has closed", { tag: "@rule-0993" }, async ({ page, context }) => {
  await serve(context);
  await page.goto(`/lab/${unit(1)}/book-a`);
  const second = await openSecondScreen(page);
  await expect(barOf(second)).toBeVisible();
  await page.close();
  await expect(barOf(second)).toHaveCount(0);
  await expect(second.getByRole("navigation", { name: "Breadcrumbs" })).toBeVisible();
});
