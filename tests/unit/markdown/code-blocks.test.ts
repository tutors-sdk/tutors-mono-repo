// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));


/**
 * Richer code blocks (Rules 0824-0832), one assertion per behaviour in the same test that drives it,
 * so mutation testing sees each check: the BDD steps assert in a Then step that a mutant's covering
 * When step never runs.
 */
describe("code styles", async () => {
  const themes = await import("../../../src/services/course/src/markdown/services/code-themes.ts");

  it("lists Match light/dark, then light styles, then dark, each group by name", () => {
    const names = themes.codeThemes.map((t: { displayName: string }) => t.displayName);
    expect(names[0]).toBe("Match light/dark");
    const light = themes.codeThemes.filter((t: { type: string }) => t.type === "light").map((t: { displayName: string }) => t.displayName);
    const dark = themes.codeThemes.filter((t: { type: string }) => t.type === "dark").map((t: { displayName: string }) => t.displayName);
    expect(names).toEqual([names[0], ...light, ...dark]);
    expect(light).toEqual([...light].sort((a, b) => a.localeCompare(b)));
    expect(dark).toEqual([...dark].sort((a, b) => a.localeCompare(b)));
    expect(light[0]).toBe("Ayu Light");
    expect(dark[0]).toBe("Andromeeda");
  });

  it("needs the light and dark pair for Match light/dark and one theme for any other style", () => {
    expect(themes.themesFor("auto")).toEqual(["github-light", "ayu-dark"]);
    expect(themes.themesFor("dracula")).toEqual(["dracula"]);
  });

  it("starts with a stored style it offers, else Match light/dark", () => {
    expect(themes.storedCodeTheme("night-owl")).toBe("night-owl");
    expect(themes.storedCodeTheme("no-such-style")).toBe("auto");
    expect(themes.storedCodeTheme(undefined)).toBe("auto");
    expect(themes.isCodeTheme("auto")).toBe(true);
  });

  it("tells a dark style from a light one, and follows the page for Match light/dark", () => {
    expect(themes.codeThemeIsDark("auto", true)).toBe(true);
    expect(themes.codeThemeIsDark("auto", false)).toBe(false);
    expect(themes.codeThemeIsDark("dracula", false)).toBe(true);
    expect(themes.codeThemeIsDark("github-light", true)).toBe(false);
    expect(themes.codeThemeIsDark("no-such-style", true)).toBe(false);
  });
});

describe("the Shiki highlighter", async () => {
  const { createShikiHighlighter } = await import("../../../src/services/course/src/markdown/services/shiki-highlighter.ts");
  const shiki = await createShikiHighlighter(["github-light", "ayu-dark"]);
  const render = (code: string, raw = "", theme = "ayu-dark") => shiki.codeToHtml(code, { lang: "js", theme, meta: { __raw: raw }, transformers: [] });
  const dom = (html: string) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return holder;
  };
  const lines = (html: string) => [...dom(html).querySelectorAll(".line")];

  it("starts with only the bundled themes it is asked for, and skips a name Shiki does not bundle", async () => {
    const fresh = await createShikiHighlighter(["github-light", "no-such-style"]);
    expect(fresh.loadedThemes()).toEqual(["github-light"]);
    await fresh.loadThemes(["dracula", "github-light", "also-not-a-style"]);
    expect(fresh.loadedThemes().sort()).toEqual(["dracula", "github-light"]);
  });

  it("numbers lines from 1, or from the number given, after Shiki's own style", () => {
    const pre = dom(render("a\nb", "showLineNumbers")).querySelector("pre")!;
    expect(pre.className).toBe("shiki ayu-dark line-numbers");
    expect(pre.getAttribute("style")).toBe("background-color:#0d1017;color:#bfbdb6;--line-start:0");
    expect(dom(render("a", 'title="x" showLineNumbers=12 {1}')).querySelector("pre")!.getAttribute("style")).toMatch(/;--line-start:11$/);
  });

  it("does not number lines for a word that only starts like the flag", () => {
    for (const raw of ["", "showLineNumbersX", "noshowLineNumbers"]) {
      expect(render("a", raw)).not.toContain("line-numbers");
    }
  });

  it("draws exactly the fence's lines, without the newline markdown adds", () => {
    expect(lines(render("a\nb\n"))).toHaveLength(2);
    expect(lines(render("a\n\nb"))).toHaveLength(3);
  });

  it("highlights lines from braces and from code marks, and marks focus and diffs", () => {
    const html = render(["a // [!code focus]", "b", "c // [!code ++]", "d // [!code --]", "e // [!code error]", "f // [!code warning]", "g // [!code highlight]"].join("\n"), "{2}");
    const classes = lines(html).map((line) => line.className);
    expect(classes).toEqual([
      "line focused",
      "line highlighted",
      "line diff add",
      "line diff remove",
      "line highlighted error",
      "line highlighted warning",
      "line highlighted"
    ]);
    expect(dom(html).querySelector("pre")!.className).toBe("shiki ayu-dark has-highlighted has-focused has-diff");
    expect(render("const word = 1; // [!code word:word]")).toContain("highlighted-word");
  });

  it("draws Match light/dark, and any style not downloaded, in both colours", () => {
    for (const theme of ["auto", "vesper"]) {
      expect(render("a", "", theme)).toMatch(/^<pre class="shiki shiki-themes github-light ayu-dark" style="background-color:light-dark\(#fff, #0d1017\)/);
    }
    expect(render("a", "", "github-light")).toMatch(/^<pre class="shiki github-light" style="background-color:#fff;/);
  });

  it("keeps transformers the markdown renderer passes", () => {
    const tag = { name: "tag", pre(node: { properties: Record<string, unknown> }) { node.properties["data-tagged"] = "yes"; } };
    const html = shiki.codeToHtml("a // [!code ++]", { lang: "js", theme: "ayu-dark", transformers: [tag] });
    expect(html).toContain('data-tagged="yes"');
    expect(html).toContain("diff add");
  });
});

describe("the reader's highlighter loading", () => {
  afterEach(() => vi.resetModules());

  it("downloads nothing before a page asks, then the pair and the current style", async () => {
    vi.resetModules();
    const { currentCodeTheme } = await import("../../../src/services/course/src/markdown/services/code-themes.ts");
    const loader = await import("../../../src/services/course/src/markdown/services/code-highlighter.ts");
    expect(await loader.loadedCodeThemes()).toEqual([]);
    await loader.prepareCodeTheme("dracula");
    expect(loader.codeHighlighterRequested()).toBe(false);
    currentCodeTheme.value = "night-owl";
    await loader.loadCodeHighlighter();
    expect((await loader.loadedCodeThemes()).sort()).toEqual(["ayu-dark", "github-light", "night-owl"]);
    await loader.prepareCodeTheme("dracula");
    expect(await loader.loadedCodeThemes()).toContain("dracula");
    await loader.prepareCodeTheme("auto");
    expect((await loader.loadedCodeThemes()).length).toBe(4);
  });
});

describe("the reader's markdown", async () => {
  const { convertMdToHtml } = await import("@tutors/tutors-model-lib");
  const { markdownService } = await import("../../../src/services/course/src/markdown/services/markdown.svelte.ts");
  const { currentCodeTheme } = await import("../../../src/services/course/src/markdown/services/code-themes.ts");
  const { loadCodeHighlighter, loadedCodeThemes } = await import("../../../src/services/course/src/markdown/services/code-highlighter.ts");
  await loadCodeHighlighter();

  it("captions a block that gives a title in double or single quotes, escaped", () => {
    expect(convertMdToHtml('```js title="a <b>.js"\nx\n```', "ayu-dark")).toMatch(/^<figure class="code-block"><figcaption class="code-block-title">a &lt;b&gt;\.js<\/figcaption><pre class="shiki ayu-dark"[^]*<\/pre><\/figure>\n$/);
    expect(convertMdToHtml("```js title='b.js'\nx\n```", "ayu-dark")).toContain('<figcaption class="code-block-title">b.js</figcaption>');
    expect(convertMdToHtml("```js subtitle=\"c.js\"\nx\n```", "ayu-dark")).not.toContain("figcaption");
    expect(convertMdToHtml('```title="d.js"\nx\n```', "ayu-dark")).toContain('<figcaption class="code-block-title">d.js</figcaption>');
  });

  it("converts a notebook's markdown, code, raw cells and outputs, in the current style", () => {
    currentCodeTheme.value = "ayu-dark";
    const course = { courseId: "c", courseUrl: "c.example", courseProtocol: "https://" };
    const notebook = {
      route: "/notebook/c/t/nb",
      cells: [
        { cellType: "markdown", source: "![x](img/a.png)" },
        { cellType: "code", source: "x = 1", outputs: [{ outputType: "stream", name: "stdout", text: "1" }] },
        { cellType: "code", outputs: [] },
        { cellType: "raw", source: "<b>" },
        { cellType: "raw" }
      ]
    };
    markdownService.convertNotebookToHtml(course as never, notebook as never);
    const [md, code, empty, raw, bare] = notebook.cells as unknown as { sourceHtml: string; outputsHtml?: string }[];
    expect(md.sourceHtml).toContain('src="https://c.example/t/nb/img/a.png"');
    expect(code.sourceHtml).toMatch(/^<pre class="shiki ayu-dark"/);
    expect(code.sourceHtml).toContain(">x </span>");
    expect(code.outputsHtml).toBe('<pre class="notebook-output-stream">1</pre>');
    expect(empty.sourceHtml).toMatch(/^<pre class="shiki ayu-dark"/);
    expect(empty.outputsHtml).toBeUndefined();
    expect(raw.sourceHtml).toBe('<pre class="text-sm font-mono whitespace-pre-wrap">&lt;b&gt;</pre>');
    expect(bare.sourceHtml).toBe('<pre class="text-sm font-mono whitespace-pre-wrap"></pre>');
    // A refresh converts again without rewriting links a second time.
    (notebook.cells[0] as { source: string }).source = "![x](img/b.png)";
    markdownService.convertNotebookToHtml(course as never, notebook as never, true);
    expect((notebook.cells[0] as unknown as { sourceHtml: string }).sourceHtml).toContain('src="img/b.png"');
    // Python unless the notebook names its kernel's language.
    expect(code.sourceHtml).toContain('<span style="color:#F29668">=</span>');
    const kotlin = { kernelLanguage: "kotlin", cells: [{ cellType: "code", source: "val x = 1" }] };
    markdownService.convertNotebookToHtml(course as never, kotlin as never);
    expect((kotlin.cells[0] as unknown as { sourceHtml: string }).sourceHtml).toContain(">val</span>");
    expect(markdownService.convertNotebookToHtml(course as never, {} as never)).toBeUndefined();
  });

  it("still draws a mermaid fence as a diagram", () => {
    expect(convertMdToHtml("```mermaid\nA-->B\n```", "ayu-dark")).toBe('<div class="mermaid">A--&gt;B\n</div>');
  });

  it("downloads a chosen style, switches, stores it and then reconverts pages", async () => {
    vi.stubGlobal("localStorage", {} as Storage);
    const seen: string[] = [];
    await markdownService.setCodeTheme("rose-pine", () => seen.push(currentCodeTheme.value));
    expect(await loadedCodeThemes()).toContain("rose-pine");
    expect(seen).toEqual(["rose-pine"]);
    expect(localStorage.codeTheme).toBe("rose-pine");
    await markdownService.setCodeTheme("no-such-style");
    expect(currentCodeTheme.value).toBe("auto");
    vi.unstubAllGlobals();
  });
});

describe("copying a code block", async () => {
  const { copyCode } = await import("../../../src/services/course/src/markdown/actions/copy-code-action.ts");
  const { createShikiHighlighter } = await import("../../../src/services/course/src/markdown/services/shiki-highlighter.ts");
  const shiki = await createShikiHighlighter(["ayu-dark"]);

  async function copy(code: string[]) {
    const page = document.createElement("div");
    page.innerHTML = shiki.codeToHtml(code.join("\n"), { lang: "js", theme: "ayu-dark", transformers: [] }).replace("</pre>", '<button class="copy"></button></pre>');
    document.body.append(page);
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void (copied = text) }, configurable: true });
    const action = copyCode(page);
    const button = page.querySelector<HTMLButtonElement>("button.copy")!;
    button.click();
    await vi.waitFor(() => expect(button.classList.contains("copied")).toBe(true));
    action.destroy();
    page.remove();
    return copied;
  }

  it("copies a diff without its removed lines, wherever they are", async () => {
    expect(await copy(["a // [!code --]", "b", "c // [!code --]"])).toBe("b\n");
    expect(await copy(["a", "b // [!code --]", "c // [!code ++]"])).toBe("a\nc ");
  });

  it("copies a block with no removed line as shown", async () => {
    expect(await copy(["a", "b"])).toBe("a\nb");
  });

  it("puts the button back two seconds after a copy", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const page = document.createElement("div");
    page.innerHTML = '<pre><code>x</code><button class="copy"></button></pre>';
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => undefined }, configurable: true });
    const action = copyCode(page);
    const button = page.querySelector<HTMLButtonElement>("button.copy")!;
    button.click();
    await vi.waitFor(() => expect(button.getAttribute("aria-label")).toBe("Code copied"));
    vi.advanceTimersByTime(2000);
    expect(button.classList.contains("copied")).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Copy code");
    action.destroy();
    vi.useRealTimers();
  });
});
