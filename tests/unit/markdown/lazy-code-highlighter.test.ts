import { describe, expect, it, vi } from "vitest";
import { mayContainCode, notebookMayContainCode } from "../../../packages/adapters/driven/render-markdown/src/code-fences";
import { createShikiHighlighter } from "../../../packages/adapters/driven/render-markdown/src/shiki-highlighter";
import { markdownService } from "../../../packages/adapters/driving/svelte-state/src/markdown/services/markdown.svelte";

vi.mock("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));

/**
 * Shiki loads on demand (Rule 0795, issue #625), so the code-style menu reads a static list
 * instead of the theme objects. These tests keep that list and the highlighter in step, and
 * pin the check that decides whether a course needs the highlighter at all.
 */
describe("lazy code highlighter", () => {
  it("offers exactly the code styles the highlighter registers, in the same order", () => {
    const shiki = createShikiHighlighter();
    expect(markdownService.codeThemes.map((t: { name: string }) => t.name)).toEqual(shiki.getLoadedThemes());
  });

  it("names each code style as Shiki does", () => {
    const shiki = createShikiHighlighter();
    for (const { name, displayName } of markdownService.codeThemes as { name: string; displayName: string }[]) {
      expect(displayName).toBe(shiki.getTheme(name).displayName);
    }
  });

  it("falls back to ayu-dark for a code style it does not offer", () => {
    vi.stubGlobal("localStorage", {} as Storage);
    markdownService.setCodeTheme("dracula");
    expect(localStorage.codeTheme).toBe("ayu-dark");
    markdownService.setCodeTheme("night-owl");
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
