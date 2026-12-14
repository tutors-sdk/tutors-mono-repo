import { describe, expect, it, vi } from "vitest";
import { mayContainCode, notebookMayContainCode } from "../../../packages/svelte/course/src/markdown/services/code-highlighter";
import { createShikiHighlighter } from "../../../packages/svelte/course/src/markdown/services/shiki-highlighter";
import { markdownService } from "../../../packages/svelte/course/src/markdown/services/markdown.svelte";
import { shikiThemes, themesFor } from "../../../packages/svelte/course/src/markdown/services/code-themes";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

vi.mock("../../../packages/svelte/runes/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));

/**
 * Shiki loads on demand (Rule 0795, issue #625), and each code style downloads when chosen
 * (Rule 0832). These tests keep the menu and the highlighter in step, and
 * pin the check that decides whether a course needs the highlighter at all.
 */
describe("lazy code highlighter", () => {
  it("lists exactly the themes the installed Shiki bundles, with Shiki's names and types", async () => {
    const shiki = createRequire(join(process.cwd(), "packages/svelte/course/package.json")).resolve("shiki/themes");
    const { bundledThemesInfo } = (await import(/* @vite-ignore */ pathToFileURL(shiki).href)) as { bundledThemesInfo: { id: string; displayName: string; type: string }[] };
    expect(shikiThemes).toEqual(bundledThemesInfo.map(({ id, displayName, type }) => ({ name: id, displayName, type })));
  });

  it("can download every code style the menu offers", async () => {
    const shiki = await createShikiHighlighter([]);
    const names = markdownService.codeThemes.flatMap((t: { name: string }) => themesFor(t.name));
    await shiki.loadThemes(names);
    expect(new Set(shiki.loadedThemes())).toEqual(new Set(names));
  });

  it("draws a code style it has not downloaded as Match light/dark instead of failing", async () => {
    const shiki = await createShikiHighlighter(themesFor("auto"));
    const html = shiki.codeToHtml("const a = 1;", { lang: "js", theme: "dracula", transformers: [] });
    expect(html).toContain('<pre class="shiki shiki-themes github-light ayu-dark"');
    expect(shiki.codeToHtml("const a = 1;", { lang: "js", theme: "ayu-dark", transformers: [] })).toContain('<pre class="shiki ayu-dark"');
  });

  it("falls back to Match light/dark for a code style it does not offer", async () => {
    vi.stubGlobal("localStorage", {} as Storage);
    await markdownService.setCodeTheme("no-such-style");
    expect(localStorage.codeTheme).toBe("auto");
    await markdownService.setCodeTheme("night-owl");
    expect(localStorage.codeTheme).toBe("night-owl");
    vi.unstubAllGlobals();
  });

  it("needs the highlighter only for text with a fenced block", () => {
    for (const md of ["```java\nx\n```", "~~~\nx\n~~~", '{"contentMd":"```py\\nx\\n```"}']) expect(mayContainCode(md)).toBe(true);
    for (const md of ["# Title", "inline `code` only", "    indented code", "~~ strike ~~"]) expect(mayContainCode(md)).toBe(false);
  });

  it("finds code in tutors.json text, in quotes and lists, and after a mermaid diagram", () => {
    expect(mayContainCode(JSON.stringify({ contentMd: "# Lab\n\n```java\nclass A {}\n```" }))).toBe(true);
    expect(mayContainCode("> ```bash\n> ls\n> ```")).toBe(true);
    expect(mayContainCode("1. step\n   ```sh\n   ls\n   ```")).toBe(true);
    expect(mayContainCode("```mermaid\ngraph TD\n```\n\n```\nplain\n```")).toBe(true);
    expect(mayContainCode("```mermaid foo\nx\n```")).toBe(true);
  });

  it("does not need the highlighter for mermaid diagrams alone", () => {
    expect(mayContainCode("```mermaid\ngraph TD\n  A-->B\n```")).toBe(false);
    expect(mayContainCode(JSON.stringify({ contentMd: "```mermaid\ngraph TD\n```\n\n~~~ mermaid\nx\n~~~" }))).toBe(false);
    expect(mayContainCode("````mermaid\n```\nnot a close\n````")).toBe(false);
    // Only a bare fence of the same character closes a diagram: these lines stay inside it.
    expect(mayContainCode("```mermaid\n~~~\nx\n```")).toBe(false);
    expect(mayContainCode("```mermaid\n```js\nx\n```")).toBe(false);
    // A closing fence may carry trailing spaces; the code after it is outside the diagram.
    expect(mayContainCode("```mermaid\nx\n```  \n```java\ny\n```")).toBe(true);
  });

  it("does not take backticks in the middle of a sentence for a fence", () => {
    expect(mayContainCode("Type ``` to start a code block.")).toBe(false);
    expect(mayContainCode("```mermaid\ngraph\n```\nWrite ```java to fence Java.")).toBe(false);
  });

  it("needs the highlighter for a notebook with a code cell or code in markdown", () => {
    expect(notebookMayContainCode({ cells: [{ cellType: "markdown", source: "# Hi" }, { cellType: "code", source: "x = 1" }] })).toBe(true);
    expect(notebookMayContainCode({ cells: [{ cellType: "markdown", source: "```py\nx\n```" }] })).toBe(true);
    expect(notebookMayContainCode({ cells: [{ cellType: "markdown", source: "# Hi" }, { cellType: "raw", source: "```py" }] })).toBe(false);
    expect(notebookMayContainCode({})).toBe(false);
  });
});
