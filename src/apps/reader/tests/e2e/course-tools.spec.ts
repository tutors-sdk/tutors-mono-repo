import { test, expect, type Page } from "@playwright/test";
import { course, duringReferenceSemester, seedOneOnline, signInAs } from "./support";

// Proves tests/bdd/features/ui/course-tools.feature: one test per scenario, titled and tagged to match.

const manual = "/course/tutors-reference-manual";

async function openCalendar(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await duringReferenceSemester(page);
  await page.goto(course);
  await page.locator(".shell-navigation").getByRole("button", { name: "View Calendar for this course" }).click();
  const calendar = page.getByRole("dialog", { name: "Semester 1 · 2026", exact: true });
  await expect(calendar.locator("tbody tr")).toHaveCount(16);
  return calendar;
}

test("Course tree opens a page and marks it current", { tag: "@rule-0040" }, async ({ page }) => {
  await page.goto("/note/tutors-reference-manual/unit-1-getting-started/note-d-properties");
  await page.getByRole("button", { name: "Open course tree", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Course Properties", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Mermaid Diagrams", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page).toHaveURL(/note-a-mermaid$/);
  await page.getByRole("button", { name: "Open course tree", exact: true }).click();
  const tree = page.getByRole("dialog");
  await expect(tree.getByRole("link", { name: "Mermaid Diagrams", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(tree.locator('a[aria-current="page"]')).toHaveCount(1);
});

test("Course tree counts stay aligned when a branch opens", { tag: "@rule-0041" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(manual);
  await page.getByRole("button", { name: "Open course tree", exact: true }).click();
  const sections = page.getByRole("dialog").locator(".tree-section");
  await expect(sections).toHaveCount(5);
  const positions = () => sections.evaluateAll(rows => rows.map(row => {
    const count = row.querySelector(".tree-count")!.getBoundingClientRect();
    const chevron = row.querySelector(".tree-chevron svg")!.getBoundingClientRect();
    const title = row.querySelector(".tree-section-title")!.getBoundingClientRect();
    return { right: count.right, arrowX: chevron.x, offset: Math.abs(count.y + count.height / 2 - chevron.y - chevron.height / 2), titleOffset: Math.abs(count.y + count.height / 2 - title.y - title.height / 2) };
  }));
  // Take the baseline after the same layout stability check as the click below.
  await sections.nth(1).click({ trial: true });
  const before = await positions();
  await sections.nth(1).click();
  for (const row of await positions()) {
    expect(row.right).toBe(before[0].right);
    expect(row.arrowX).toBe(before[0].arrowX);
    expect(row.offset).toBeLessThan(1);
    expect(row.titleOffset).toBeLessThan(1);
  }
});

test("Calendar filters to assessment weeks", { tag: "@rule-0042" }, async ({ page }) => {
  const calendar = await openCalendar(page);
  await expect(calendar.locator(".week-number").first()).toHaveText("Week No. 0");
  await calendar.getByRole("combobox", { name: "Show", exact: true }).selectOption("assessments");
  await expect(calendar.locator("tbody tr")).toHaveCount(3);
});

test("Calendar filter draws one arrow", { tag: "@rule-0863" }, async ({ page }) => {
  const calendar = await openCalendar(page);
  const filter = calendar.getByRole("combobox", { name: "Show", exact: true });
  const { appearance, backgroundImage } = await filter.evaluate(select => {
    const style = getComputedStyle(select);
    return { appearance: style.appearance, backgroundImage: style.backgroundImage };
  });
  // A select draws the browser's own arrow unless its appearance is none; the theme's forms layer adds a second as a background image.
  expect(appearance === "none" || backgroundImage === "none", `appearance ${appearance}, background ${backgroundImage}`).toBe(true);
});

test("This week focuses the current week", { tag: "@rule-0043" }, async ({ page }) => {
  const calendar = await openCalendar(page);
  await calendar.getByRole("combobox", { name: "Show", exact: true }).selectOption("assessments");
  await calendar.getByRole("button", { name: "This week", exact: true }).click();
  await expect(calendar.locator("tbody tr")).toHaveCount(16);
  await expect(calendar.locator('[aria-current="date"]')).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await calendar.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await calendar.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/\/course\/reference-course$/);
});

/** How many steps the open tour holds, read off its own "n / total" counter. */
async function tourStepCount(page: Page): Promise<number> {
  const counter = page.locator(".tour-tooltip span").first();
  await expect(counter).toBeVisible();
  return Number((await counter.textContent())!.split("/")[1]);
}

/**
 * Walks the open tour forward until it reaches the step with this title. Which number that step is
 * depends on what the reader can see, so the test asks for the step by name rather than by count.
 */
async function advanceTo(page: Page, title: string) {
  const tour = page.getByRole("dialog", { name: "Guided tour", exact: true });
  const heading = tour.getByRole("heading", { name: title, exact: true });
  for (let step = 0; step < 40 && !(await heading.isVisible()); step++) {
    await tour.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(heading).toBeVisible();
}

test("Tour points at the visible course tree control", { tag: "@rule-0044" }, async ({ page }) => {
  await page.goto(manual);
  const preferences = page.getByRole("button", { name: "Preferences", exact: true });
  const tour = page.getByRole("dialog", { name: "Guided tour", exact: true });
  // Responsive layouts can leave a hidden copy ahead of the visible target.
  await page.evaluate(() => {
    const hidden = document.createElement("div");
    hidden.dataset.tour = "toc";
    hidden.style.display = "none";
    document.body.prepend(hidden);
  });
  for (const theme of ["tutors", "dyslexia"]) {
    await preferences.click();
    await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(theme);
    await page.getByRole("button", { name: "Start Tour", exact: true }).click();
    await advanceTo(page, "Course Tree");
    const target = (await page.locator('[data-tour="toc"]:visible').boundingBox())!;
    const tooltip = page.locator(".tour-tooltip");
    await expect.poll(async () => Math.abs((await tooltip.boundingBox())!.x - target.x - target.width - 12), theme).toBeLessThan(1);
    const box = (await tooltip.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(16);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height - 14);
    expect(await tooltip.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await tour.getByRole("button", { name: "Next", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(tour.locator('button:not([tabindex="-1"])').first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(tour).not.toBeVisible();
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await preferences.click();
  await page.getByRole("button", { name: "Start Tour", exact: true }).click();
  // The narrowest viewport and the last step together: the step a long tour ends on is the one with the
  // least room left for its tooltip.
  const steps = await tourStepCount(page);
  for (let step = 1; step < steps; step++) {
    if (await tour.getByRole("heading", { name: "Open the Menu", exact: true }).isVisible()) {
      await page.locator(".mobile-menu button").click();
      await expect(tour.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
    } else await tour.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(tour.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  expect(await page.locator(".tour-tooltip").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tour).not.toBeVisible();
});

test("Course creator downloads the new course", { tag: "@rule-0045" }, async ({ page }) => {
  await page.goto("/create");
  await page.getByLabel("Course Name", { exact: false }).fill("UI test course");
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByLabel("Number of Units", { exact: true }).fill("1");
  await page.getByLabel("Topics per Unit", { exact: true }).fill("1");
  await page.getByLabel("Include a README", { exact: true }).check();
  await page.getByLabel("README description", { exact: true }).fill("A course for testing the new UI.");
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByText("course.md", { exact: true }).click();
  await expect(page.locator("details[open] pre")).toContainText("UI test course");
  await page.getByRole("button", { name: "Generate →", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ui-test-course.zip", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("ui-test-course.zip");
  await expect(page.getByText("Downloaded!", { exact: true })).toBeVisible();
});

test("The online row carries the count", { tag: "@rule-0239" }, async ({ page }) => {
  await seedOneOnline(page);
  // Locating by this name is itself the test that the badge is announced: the row reads "View Online"
  // and the number comes from the badge, so a hidden badge would leave the count unsaid.
  const row = page.locator(".shell-navigation").getByRole("button", { name: "View Online 1", exact: true });
  await expect(row.locator(".online-count")).toHaveText("1");
  await expect(page.locator('[data-tour="profile"] .online-count')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Course navigation", exact: true }).click();
  const navigation = page.getByRole("dialog", { name: "Course navigation", exact: true });
  const phoneRow = navigation.getByRole("button", { name: "View Online 1", exact: true });
  await expect(phoneRow.locator(".online-count")).toHaveText("1");
  expect((await phoneRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await phoneRow.click();
  const online = page.getByRole("dialog", { name: "View Online", exact: true });
  await expect(online).toContainText("UI Preview");
  await online.getByRole("button", { name: "Close", exact: true }).click();
  await expect(online).not.toBeVisible();
  await expect(phoneRow).toBeFocused();
});

test("With nobody online no count is drawn", { tag: "@rule-0239" }, async ({ page }) => {
  await seedOneOnline(page, { online: 0 });
  // Nothing to count, so no badge and no stray "0" in the name.
  const row = page.locator(".shell-navigation").getByRole("button", { name: "View Online", exact: true });
  await expect(row).toBeVisible();
  await expect(row.locator(".online-count")).toHaveCount(0);
  await expect(page.locator('[data-tour="profile"] .online-count')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Course navigation", exact: true }).click();
  const navigation = page.getByRole("dialog", { name: "Course navigation", exact: true });
  const phoneRow = navigation.getByRole("button", { name: "View Online", exact: true });
  await expect(phoneRow).toBeVisible();
  await expect(phoneRow.locator(".online-count")).toHaveCount(0);
});

test("Online list opens as a dialog", { tag: "@rule-0046" }, async ({ page }) => {
  await seedOneOnline(page);
  await page.locator(".shell-navigation").getByRole("button", { name: "View Online 1", exact: true }).click();
  const online = page.getByRole("dialog", { name: "View Online", exact: true });
  await expect(online).toBeVisible();
  await expect(online).toHaveAttribute("data-presentation", "dialog");
  await expect(online).toContainText("UI Preview");
  const card = (await online.locator(".activity-card").boundingBox())!;
  const grid = (await online.locator(".online-grid").boundingBox())!;
  expect(card.width).toBeLessThan(grid.width * 0.6);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await online.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(online).toHaveCSS("height", "844px");
});

// Tutors Time's links read the activity that presence sharing produces, so they show only once it is allowed (Rule 0835).
const sharing = { analytics: true, presence: true };

test("Course tools withholds class activity from a student", { tag: "@rule-0063" }, async ({ page }) => {
  await page.goto(course);
  await signInAs(page, "student", sharing);
  const navigation = page.locator(".shell-navigation");
  await expect(navigation.getByRole("link", { name: "My time", exact: true })).toHaveAttribute("href", "/time/reference-course");
  await expect(navigation.getByRole("link", { name: "Live now" })).toHaveAttribute("href", "https://live.tutors.dev/reference-course");
  await expect(navigation.getByRole("link", { name: "Class activity" })).toHaveCount(0);
});

test("Course tools offers class activity to an educator", { tag: "@rule-0063" }, async ({ page }) => {
  await page.goto(course);
  await signInAs(page, "lecturer", sharing);
  const classActivity = page.locator(".shell-navigation").getByRole("link", { name: "Class activity" });
  await expect(classActivity).toHaveAttribute("href", "https://time.tutors.dev/reference-course");
  await expect(classActivity).toHaveAttribute("target", "_blank");
});

/**
 * The text of each row of the sidebar's Learn section, in order. Learn runs from its own heading to
 * whichever comes first: the next section heading, or the Tools group (a div, so a heading nested
 * inside it is not a sibling to stop at).
 */
async function learnRows(page: Page): Promise<string[]> {
  return page.locator(".shell-navigation .navigation-scroll").evaluate(scroll => {
    const children = [...scroll.children];
    const learn = children.findIndex(el => el.matches(".nav-section") && el.textContent?.trim() === "Learn");
    const rows: string[] = [];
    for (const el of children.slice(learn + 1)) {
      if (el.matches(".nav-section, .tool-section")) break;
      rows.push(el.textContent!.trim());
    }
    return rows;
  });
}

test("Learn section ends with Educator Control for an educator", { tag: "@rule-0217" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await signInAs(page, "lecturer");
  const sidebar = page.locator(".shell-navigation");
  await expect(sidebar.getByRole("button", { name: "Open Educator Control", exact: true })).toBeVisible();
  const rows = await learnRows(page);
  expect(rows.at(-1)).toBe("Educator Control");
  expect(rows).toContain("Course Info");
  await sidebar.getByRole("button", { name: "Open Educator Control", exact: true }).click();
  // Course info is its own row a few lines above, so the panel is administration only and opens on it.
  const panel = page.getByRole("dialog", { name: "Educator Control", exact: true });
  await expect(panel.getByRole("tab", { name: "Content Locks", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("tab", { name: "Course Info", exact: true })).toHaveCount(0);
});

test("Side menu runs Learn, Activity, Companions", { tag: "@rule-0240" }, async ({ page }) => {
  await seedOneOnline(page);
  // Course tools holds only the whiteboard, which this course has not got, so that heading stays hidden
  // and the sections a reader sees are the three the order is about.
  await expect(page.locator(".shell-navigation .nav-section:visible")).toHaveText(["Learn", "Activity", "Companions"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Course navigation", exact: true }).click();
  const navigation = page.getByRole("dialog", { name: "Course navigation", exact: true });
  await expect(navigation.locator(".nav-section:visible")).toHaveText(["Learn", "Activity", "Companions"]);
});

test("Learn section withholds Educator Control from a student", { tag: "@rule-0217" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await signInAs(page, "student");
  const sidebar = page.locator(".shell-navigation");
  await expect(sidebar.getByRole("button", { name: "Open course info", exact: true })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Open Educator Control" })).toHaveCount(0);
  const rows = await learnRows(page);
  expect(rows).toContain("Course Info");
  expect(rows).not.toContain("Educator Control");
});

/**
 * Starts the tour and reads the title of every step, pressing Next until the last. The tooltip shows
 * "n / total", so the count comes from the tour itself rather than from a number this file guesses.
 */
async function tourStepTitles(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByRole("button", { name: "Start Tour", exact: true }).click();
  const tour = page.getByRole("dialog", { name: "Guided tour", exact: true });
  await expect(tour).toBeVisible();
  const total = await tourStepCount(page);
  const titles: string[] = [];
  for (let step = 0; step < total; step++) {
    const title = (await tour.getByRole("heading").textContent())!.trim();
    titles.push(title);
    if (title === "Open the Menu") {
      const trigger = page.locator(".mobile-menu button");
      await expect(page.getByRole("dialog", { name: "Course navigation", exact: true })).not.toBeVisible();
      await expect(tour.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
      await expect(trigger).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(tour.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(tour.locator(".tour-tooltip").getByRole("button", { name: "Skip", exact: true })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(trigger).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(tour.getByRole("heading", { name: title, exact: true })).not.toBeVisible();
    } else {
      if (title.endsWith("Card") || title === "Your Courses") {
        await expect(page.getByRole("dialog", { name: "Course navigation", exact: true })).not.toBeVisible();
      }
      await tour.getByRole("button", { name: step === total - 1 ? "Done" : "Next", exact: true }).click();
    }
  }
  await expect(tour).not.toBeVisible();
  return titles;
}

test("Tour crosses the header, descends the side menu, then reaches the cards", { tag: "@rule-0244" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Header left to right, then the side menu top to bottom, then the one kind of card a course home
  // shows. An anonymous reader gets no Educator Control, no whiteboard and no activity rows, and this
  // course has no whiteboard either, so none of those steps is offered.
  for (const width of [1440, 1023, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(course);
    await expect(page.locator(".resource-card[data-lo-type='topic']").first()).toBeVisible();
    const mobile = width <= 1023;
    expect(await tourStepTitles(page)).toEqual([
      "Course Title", ...(mobile ? ["Course Tree"] : []), "Search", "Theme & Layout", "Your Profile",
      ...(mobile ? ["Open the Menu"] : []), "Overview", "Course Info", ...(!mobile ? ["Course Tree"] : []),
      "Resources", "Calendar", "LLM Export", "Edit this Course", "Companions", "Topic Card"
    ]);
  }
  // Back never opens the drawer for the reader; cancellation restores its closed state.
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByRole("button", { name: "Start Tour", exact: true }).click();
  const tour = page.getByRole("dialog", { name: "Guided tour", exact: true });
  await advanceTo(page, "Open the Menu");
  await page.locator(".mobile-menu button").click();
  await expect(tour.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await tour.getByRole("button", { name: "Back", exact: true }).click();
  await expect(tour.getByRole("heading", { name: "Open the Menu", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Course navigation", exact: true })).not.toBeVisible();
  await page.locator(".mobile-menu button").click();
  await expect(tour.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await advanceTo(page, "Topic Card");
  await page.keyboard.press("ArrowLeft");
  await expect(tour.getByRole("heading", { name: "Open the Menu", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).not.toBeVisible();
  await expect(page.locator(".mobile-menu button")).toHaveAttribute("aria-expanded", "false");
});

test("Tour explains each kind of card on the page once", { tag: "@rule-0242" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/topic/reference-course/topic-01-typical");
  await expect(page.locator(".resource-card[data-lo-type]").first()).toBeVisible();
  // The kinds the page actually draws, in the order they first appear - read from the canvas, so the
  // expectation cannot drift from the course content the way a written list would.
  const kinds = await page.locator(".resource-card[data-lo-type]").evaluateAll(cards => [...new Set(cards.map(card => (card as HTMLElement).dataset.loType))]);
  expect(kinds).toEqual(["talk", "lab", "notebook", "tutorial", "note", "web", "archive"]);
  // This published topic has no whiteboard; two copies exercise its name and deduplication.
  await page.locator(".resource-card").last().evaluate(card => {
    for (let i = 0; i < 2; i++) {
      const whiteboard = card.cloneNode(true) as HTMLElement;
      whiteboard.dataset.loType = "whiteboard";
      card.parentElement!.parentElement!.append(whiteboard);
    }
  });
  const titles = await tourStepTitles(page);
  expect(titles.slice(-kinds.length - 1)).toEqual(["Slides Card", "Lab Card", "Notebook Card", "Tutorial Card", "Note Card", "Web Link Card", "Archive Card", "Whiteboard Card"]);
  expect(new Set(titles).size).toBe(titles.length);
});

test("Home page has a tour of its own", { tag: "@rule-0243" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // A course in the visit history gives the list a card to point at. A step whose target is not drawn
  // is dropped before the tour opens, so with an empty history the card step would never be offered.
  await page.addInitScript(() =>
    localStorage.setItem("courseVisits", JSON.stringify([{ id: "reference-course", title: "Reference Course", lastVisit: new Date().toISOString(), credits: "10", visits: 1 }]))
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    await expect(page.locator('[data-tour="course-card"]').first()).toBeVisible();
    expect(await tourStepTitles(page)).toEqual([
      "Tutors", "Theme & Layout", "Your Profile", ...(width <= 1023 ? ["Open the Menu"] : []),
      "My Courses", "Catalogue", "Live", "Time", "Create a Course", "Documentation",
      "Your Courses", "A Course Card"
    ]);
  }
});
