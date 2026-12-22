import { test, expect, type Page } from "@playwright/test";
import { course } from "./support";

// Proves tests/bdd/features/ui/preferences-and-themes.feature: one test per scenario, titled and tagged to match.

const note = "/note/tutors-reference-manual/unit-1-getting-started/note-a-getting-started";

test("Preferences menu offers its choices above the page", { tag: "@rule-0037" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(course);
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  const preferences = page.getByRole("dialog", { name: "Preferences", exact: true });
  await expect(preferences.getByRole("heading", { name: "Preferences", exact: true })).toBeVisible();
  await expect(preferences.getByRole("combobox", { name: "Theme", exact: true }).locator("option")).toHaveCount(9);
  await expect(preferences.getByRole("button", { name: "Light", exact: true })).toBeVisible();
  await expect(preferences.getByRole("button", { name: "Dark", exact: true })).toBeVisible();
  await expect(preferences.getByRole("combobox", { name: "Language" }).locator("option")).toHaveCount(7);
  // Cards have one fixed geometry, so neither a density nor a card-style choice is offered.
  await expect(preferences.getByRole("combobox", { name: "Density" })).toHaveCount(0);
  await expect(preferences.getByRole("combobox", { name: "Card Style" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await preferences.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // Hit testing catches the course-title row painting over the portalled menu. Poll: the popover is
  // positioned a frame after it becomes visible, and until then it sits over the header.
  await expect.poll(() => preferences.evaluate(el => {
    const box = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + 20));
  })).toBe(true);
});

test("Every theme is readable in both appearances", { tag: "@rule-0038" }, async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(note);
  await expect(page.locator(".reading-panel")).toBeVisible();
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  const preferences = page.getByRole("dialog", { name: "Preferences", exact: true });
  const theme = preferences.getByRole("combobox", { name: "Theme", exact: true });
  const names = await theme.locator("option").evaluateAll(options => options.map(option => (option as HTMLOptionElement).value));
  const surfaces = new Set<string>();
  for (const name of names) {
    await theme.selectOption(name);
    await expect(page.locator("html")).toHaveAttribute("data-theme", name);
    for (const mode of ["Light", "Dark"]) {
      await preferences.getByRole("button", { name: mode, exact: true }).click();
      const style = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        const luminance = (color: string) => {
          context.fillStyle = color; context.fillRect(0, 0, 1, 1);
          const rgb = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
        };
        const contrast = (fg: string, bg: string) => {
          const a = luminance(fg), b = luminance(bg);
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        };
        const panel = getComputedStyle(document.querySelector(".reading-panel")!);
        const menu = document.querySelector(".paper-popover")!;
        const label = getComputedStyle(document.querySelector(".preference-field > span")!);
        return {
          surface: panel.backgroundColor,
          text: contrast(getComputedStyle(document.body).color, panel.backgroundColor),
          label: contrast(label.color, getComputedStyle(menu).backgroundColor),
          gap: Math.abs(menu.getBoundingClientRect().top - document.querySelector(".shell-header")!.getBoundingClientRect().bottom)
        };
      });
      surfaces.add(style.surface);
      expect(style.text, `${name} ${mode} body contrast`).toBeGreaterThanOrEqual(4.5);
      expect(style.label, `${name} ${mode} label contrast`).toBeGreaterThanOrEqual(4.5);
      expect(style.gap, `${name} ${mode} menu below header`).toBeLessThanOrEqual(1);
    }
  }
  expect(surfaces.size).toBeGreaterThan(7);
});

test("Dyslexia theme survives a reload", { tag: "@rule-0039" }, async ({ page }) => {
  await page.goto(note);
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption("dyslexia");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dyslexia");
  const prose = page.locator(".reading-panel > .prose");
  await expect(prose).toHaveCSS("font-size", "20px");
  await expect(prose).toHaveCSS("line-height", "37px");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("OpenDyslexic");
  expect(await page.evaluate(async () => (await document.fonts.load("20px OpenDyslexic")).length)).toBeGreaterThan(0);
});

async function chooseTheme(page: Page, name: string) {
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(name);
  await page.keyboard.press("Escape");
}

test("Snow falls behind the page in the Festive theme", { tag: "@rule-0956" }, async ({ page }) => {
  await page.goto("/");
  const flakes = page.locator(".festive-snow > span");
  await expect(page.getByRole("button", { name: "Preferences", exact: true })).toBeVisible();
  await expect(flakes).toHaveCount(0);
  await chooseTheme(page, "festive");
  const top = () => flakes.first().evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeGreaterThan(5);
  // A wrapper that paints its own background hides the snow, so compare what is drawn with and without it.
  await page.evaluate(() => document.getAnimations().forEach(animation => animation.pause()));
  const drawn = async (visibility: string) => {
    await page.locator(".festive-snow").evaluate((el: HTMLElement, value) => { el.style.visibility = value; }, visibility);
    return (await page.screenshot()).toString("base64");
  };
  // Icons load after the page does, so wait for a moment when nothing but the snow changes between the pictures.
  await expect.poll(async () => {
    const [snowing, bare, snowingAgain] = [await drawn("visible"), await drawn("hidden"), await drawn("visible")];
    return snowing === snowingAgain && snowing !== bare;
  }, { message: "the page should look different without its snow" }).toBe(true);
  expect(await page.locator(".festive-snow").evaluate(el => Number(getComputedStyle(el).zIndex))).toBeLessThan(0);
  await expect(page.locator(".festive-snow")).toHaveAttribute("aria-hidden", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "festive");
  await expect(flakes.first()).toBeVisible();
  await chooseTheme(page, "tutors");
  await expect(flakes).toHaveCount(0);
});

test("No snow for a student who asks for reduced motion", { tag: "@rule-0957" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await chooseTheme(page, "festive");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "festive");
  await expect(page.locator(".festive-snow")).toBeHidden();
});

/** French, chosen the way the language menu stores it: a cookie the server reads on every request. */
async function chooseFrench(page: Page) {
  await page.context().addCookies([{ name: "locale", value: "fr", url: "http://localhost:5173" }]);
}

test("Skip link and course tree in French", { tag: "@rule-0864" }, async ({ page }) => {
  await chooseFrench(page);
  await page.goto("/course/tutors-reference-manual");
  await expect(page.locator("a.skip-link")).toHaveText("Aller au contenu");
  await page.getByRole("button", { name: "Ouvrir l'arborescence du cours", exact: true }).click();
  const tree = page.getByRole("dialog");
  await expect(tree.getByRole("link", { name: "Vue d'ensemble du cours", exact: true })).toBeVisible();
  await expect(tree.getByText("Sommaire", { exact: true })).toBeVisible();
  await expect(tree.getByRole("tree", { name: "Contenu du cours", exact: true })).toBeVisible();
});

test("Wall links on the Resources page in French", { tag: "@rule-0864" }, async ({ page }) => {
  await chooseFrench(page);
  await page.goto("/search/reference-course");
  const walls = page.locator("details.resource-walls");
  await walls.locator("summary").click();
  await expect(walls.getByRole("link", { name: "Tous les laboratoires du cours", exact: true })).toBeVisible();
  for (const link of await walls.getByRole("link").all()) await expect(link).not.toHaveText(/^All .* in the course$/);
});

test("A note's contents heading in French", { tag: "@rule-0864" }, async ({ page }) => {
  await chooseFrench(page);
  await page.goto("/note/tutors-reference-manual/unit-1-getting-started/note-d-properties");
  await expect(page.locator("details.table-of-contents summary")).toHaveText("Sur cette page");
});

test("Error page in French", { tag: "@rule-0864" }, async ({ page }) => {
  await chooseFrench(page);
  await page.goto("/course/no-such-course-at-all");
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { level: 2 })).toHaveText("Page introuvable");
  await expect(alert).toContainText("La page que vous cherchez n'existe pas.");
  await expect(alert.getByRole("navigation", { name: "Options de reprise après l'erreur", exact: true })).toBeVisible();
  await expect(alert.getByRole("link", { name: "Accueil", exact: true })).toHaveAttribute("href", "/");
  await expect(alert.getByRole("link", { name: "Signaler un problème", exact: true })).toBeVisible();
});
