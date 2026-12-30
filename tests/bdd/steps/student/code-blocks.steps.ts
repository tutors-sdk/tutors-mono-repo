// @vitest-environment happy-dom
/**
 * Richer code blocks (Rules 0824-0832): the reader's real Shiki highlighter, downloaded the way a
 * course page downloads it, rendering lecturers' fenced blocks through the markdown renderer.
 */
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { convertMdToHtml } from "@tutors/tutors-model-lib";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

vi.mock("../../../../src/platform/runes/src/index.svelte.ts", () => import("../../support/runes-stub.ts"));

const { markdownService, currentCodeTheme } = await import("../../../../src/services/course/src/markdown/services/markdown.svelte.ts");
const { loadCodeHighlighter, loadedCodeThemes } = await import("../../../../src/services/course/src/markdown/services/code-highlighter.ts");
const { storedCodeTheme } = await import("../../../../src/services/course/src/markdown/services/code-themes.ts");
const { copyCode } = await import("../../../../src/services/course/src/markdown/actions/copy-code-action.ts");
const { themeService } = await import("../../../../src/ui/themes/src/services/themes.svelte.ts");

// Shiki's own catalogue, resolved from the reader package that depends on it.
const shikiThemes = createRequire(join(process.cwd(), "src/services/course/package.json")).resolve("shiki/themes");
const { bundledThemesInfo } = (await import(/* @vite-ignore */ pathToFileURL(shikiThemes).href)) as { bundledThemesInfo: { id: string; type: string }[] };

const feature = await loadFeature("tests/bdd/features/student/code-blocks.feature");


describeFeature(feature, ({ Rule }) => {
  let html = "";
  let codeStyle = "";
  let copied = "";

  const fence = (info: string, lines: string[]) => ["```" + info, ...lines, "```"].join("\n");
  const render = (info: string, lines: string[], style = "ayu-dark") => {
    html = convertMdToHtml(fence(info, lines), style);
  };
  const dom = () => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return holder;
  };
  const lines = () => [...dom().querySelectorAll<HTMLElement>(".line")];
  const plainLines = (count: number) => Array.from({ length: count }, (_, i) => `const line${i + 1} = ${i + 1};`);

  const loaded = async () => {
    await loadCodeHighlighter();
  };
  const withMeta = (_ctx: unknown, lang: string, meta: string, count: number) => render(`${lang} ${meta}`.trim(), plainLines(count));
  const marked = (_ctx: unknown, lang: string, ...marks: string[]) =>
    render(lang, marks.map((mark, i) => `const value${i + 1} = ${i + 1}; // [!code ${mark}]`));
  const noneHighlighted = () => expect(lines().filter((line) => line.classList.contains("highlighted"))).toHaveLength(0);
  const colouredAlone = (_ctx: unknown, style: string) => {
    expect(html).toContain(`<pre class="shiki ${style}"`);
    expect(html).not.toContain("light-dark(");
  };

  Rule("Where a fenced code block asks for line numbers, the reader shall number every line of the block from the number given, or from 1.", ({ RuleScenario }) => {
    RuleScenario("A code block numbers its lines from the number given", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("the code block shall number its lines starting at {int}", (_ctx, start: number) => {
        const pre = dom().querySelector("pre")!;
        expect(pre.classList.contains("line-numbers")).toBe(true);
        // The CSS counter starts one below the first number shown.
        expect(pre.getAttribute("style")).toContain(`--line-start:${start - 1}`);
        expect(lines()).toHaveLength(3);
        // The numbers are drawn by CSS, so the code's text holds none of them.
        expect(dom().querySelector("code")!.textContent).not.toMatch(/^\s*10/);
      });
    });

    RuleScenario("A code block that does not ask for line numbers has none", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("the code block shall not number its lines", () => {
        expect(dom().querySelector("pre")!.classList.contains("line-numbers")).toBe(false);
        expect(html).not.toContain("--line-start");
      });
    });
  });

  Rule("Where a fenced code block lists line numbers in braces, the reader shall highlight those lines.", ({ RuleScenario }) => {
    RuleScenario("The lines listed in braces are highlighted", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("lines {int}, {int} and {int} of the code block shall be highlighted", (_ctx, a: number, b: number, c: number) => {
        const highlighted = lines().flatMap((line, i) => (line.classList.contains("highlighted") ? [i + 1] : []));
        expect(highlighted).toEqual([a, b, c]);
      });
    });

    RuleScenario("A code block with no braces highlights no line", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("no line of the code block shall be highlighted", noneHighlighted);
    });
  });

  Rule("Where a line of a fenced code block ends with a code mark comment, the reader shall show the line as highlighted, focused, added or removed without the comment.", ({ RuleScenario }) => {
    RuleScenario("Each code mark marks its line and disappears", ({ Given, When, Then, And }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block marks its lines with {string}, {string}, {string} and {string}", marked);
      Then("the lines shall be shown as {string}, {string}, {string} and {string}", (_ctx: unknown, ...classes: string[]) => {
        const shown = lines();
        expect(shown).toHaveLength(classes.length);
        classes.forEach((names, i) => {
          for (const name of names.split(" ")) expect(shown[i].classList.contains(name)).toBe(true);
        });
      });
      And("the code block shall not show any {string} comment", (_ctx, notation: string) => {
        expect(dom().textContent).not.toContain(notation);
      });
    });

    RuleScenario("A comment that is not a code mark stays in the code", ({ Given, When, Then, And }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block ends a line with the comment {string}", (_ctx, lang: string, comment: string) => {
        render(lang, [`const kept = 1; ${comment}`]);
      });
      Then("no line of the code block shall be highlighted", noneHighlighted);
      And("the code block shall show the comment {string}", (_ctx, comment: string) => {
        expect(dom().textContent).toContain(comment);
      });
    });
  });

  Rule("Where a fenced code block gives a title, the reader shall show the title as the caption of the code block.", ({ RuleScenario }) => {
    RuleScenario("A titled code block shows its file name above the code", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("the code block shall have the caption {string}", (_ctx, caption: string) => {
        expect(html).toMatch(new RegExp(`^<figure class="code-block"><figcaption class="code-block-title">${caption}</figcaption><pre class="shiki`));
        expect(dom().querySelectorAll("figure pre .line")).toHaveLength(2);
      });
    });

    RuleScenario("A code block with no title has no caption", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block with {string} and {int} lines is rendered", withMeta);
      Then("the code block shall have no caption", () => {
        expect(html).not.toContain("<figcaption");
        expect(html.startsWith("<pre")).toBe(true);
      });
    });
  });

  Rule("When a student copies a code block that shows removed lines, the reader shall copy the code without the removed lines.", ({ RuleScenario }) => {
    RuleScenario("Copying a diff copies the code as it is after the change", ({ Given, And, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      And("a lecturer's {string} code block marks its lines with {string}, {string}, {string} and {string}", marked);
      When("a student presses the code block's copy button", async () => {
        const page = document.createElement("div");
        page.innerHTML = html;
        document.body.append(page);
        const writeText = vi.fn(async (text: string) => {
          copied = text;
        });
        Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
        const action = copyCode(page);
        page.querySelector<HTMLButtonElement>("button.copy")!.click();
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
        action.destroy();
        page.remove();
      });
      Then("the clipboard shall hold every line but the removed one, without any {string} comment", (_ctx, notation: string) => {
        expect(copied.trimEnd()).toBe(["const value1 = 1;", "const value2 = 2;", "const value3 = 3;"].join("\n"));
        expect(copied).not.toContain(notation);
      });
    });
  });

  Rule("While the code style is Match light/dark, the reader shall colour code in GitHub Light on a light page and in Ayu Dark on a dark page.", ({ RuleScenario }) => {
    RuleScenario("Code carries both colours and the page's colour scheme picks one", ({ Given, When, Then, And }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block is rendered in the code style {string}", (_ctx, lang: string, style: string) => {
        render(lang, ["const answer = 42;"], style);
      });
      Then("each coloured part of the code block shall carry its GitHub Light and its Ayu Dark colour", () => {
        const pre = dom().querySelector("pre")!;
        expect(pre.className).toBe("shiki shiki-themes github-light ayu-dark");
        // GitHub Light's and Ayu Dark's backgrounds, the light one first.
        expect(pre.getAttribute("style")).toMatch(/background-color:light-dark\(#fff, #0d1017\)/i);
        const tokens = [...pre.querySelectorAll<HTMLElement>(".line span[style]")];
        expect(tokens.length).toBeGreaterThan(0);
        for (const token of tokens) expect(token.getAttribute("style")).toMatch(/^color:light-dark\(#[0-9a-f]{6}(?:[0-9a-f]{2})?, #[0-9a-f]{6}(?:[0-9a-f]{2})?\);/i);
      });
      And("the page's light or dark colour scheme shall choose between them", () => {
        // CSS light-dark() picks by the root's color-scheme, which the display mode sets.
        themeService.setDisplayMode("dark");
        expect(document.documentElement.style.colorScheme).toBe("dark");
        themeService.setDisplayMode("light");
        expect(document.documentElement.style.colorScheme).toBe("light");
      });
    });

    RuleScenario("A chosen code style keeps its colours on a light page", ({ Given, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      When("a lecturer's {string} code block is rendered in the code style {string}", (_ctx, lang: string, style: string) => {
        render(lang, ["const answer = 42;"], style);
      });
      Then("the code block shall be coloured in {string} alone", colouredAlone);
    });
  });

  Rule("While a student has not chosen a code style, the reader shall use the code style Match light/dark.", ({ RuleScenario }) => {
    const starts = () => {
      codeStyle = storedCodeTheme(localStorage.codeTheme);
    };
    const is = (_ctx: unknown, style: string) => expect(codeStyle).toBe(style);

    RuleScenario("A student who never chose a code style gets Match light/dark", ({ Given, When, Then }) => {
      Given("a student who has never chosen a code style", () => localStorage.removeItem("codeTheme"));
      When("the reader starts", starts);
      Then("the code style shall be {string}", is);
    });

    RuleScenario("A student's chosen code style is kept", ({ Given, When, Then }) => {
      Given("a student who chose the code style {string}", (_ctx, style: string) => {
        localStorage.codeTheme = style;
      });
      When("the reader starts", starts);
      Then("the code style shall be {string}", is);
    });
  });

  Rule("The reader shall offer every code style the code highlighter bundles, grouped as light and dark, after Match light/dark.", ({ RuleScenario }) => {
    RuleScenario("The code style menu lists every bundled style", ({ When, Then, And }) => {
      let menu: { name: string; displayName: string; type: string }[] = [];
      When("a student opens the code style menu", () => {
        menu = markdownService.codeThemes;
      });
      Then("the first choice shall be {string} named {string}", (_ctx, name: string, displayName: string) => {
        expect(menu[0]).toEqual({ name, displayName, type: "auto" });
      });
      And("the menu shall offer every code style the highlighter bundles, each in the light or dark group the highlighter gives it", () => {
        const offered = menu.slice(1);
        expect(offered.map((t) => t.name).sort(byCodeUnit)).toEqual(bundledThemesInfo.map((t) => t.id).sort(byCodeUnit));
        for (const theme of offered) expect(theme.type).toBe(bundledThemesInfo.find((t) => t.id === theme.name)!.type);
        const firstDark = offered.findIndex((t) => t.type === "dark");
        expect(offered.slice(0, firstDark).every((t) => t.type === "light")).toBe(true);
        expect(offered.slice(firstDark).every((t) => t.type === "dark")).toBe(true);
      });
    });
  });

  Rule("When a student chooses a code style, the reader shall download that style's colours before showing code in it.", ({ RuleScenario }) => {
    RuleScenario("A newly chosen code style is downloaded, then used", ({ Given, And, When, Then }) => {
      Given("the code highlighter is loaded", loaded);
      And("the code highlighter has not downloaded the code style {string}", async (_ctx, style: string) => {
        expect(await loadedCodeThemes()).not.toContain(style);
      });
      When("a student chooses the code style {string}", async (_ctx, style: string) => {
        await markdownService.setCodeTheme(style);
      });
      Then("the code highlighter shall have downloaded the code style {string}", async (_ctx, style: string) => {
        expect(await loadedCodeThemes()).toContain(style);
        expect(currentCodeTheme.value).toBe(style);
      });
      And("a lecturer's {string} code block shall be coloured in {string} alone", (_ctx, lang: string, style: string) => {
        render(lang, ["const answer = 42;"], currentCodeTheme.value);
        colouredAlone(_ctx, style);
      });
    });
  });
});
