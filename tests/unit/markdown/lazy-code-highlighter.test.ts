import { describe, expect, it, vi } from "vitest";
import { mayContainCode } from "../../../packages/svelte/course/src/markdown/services/code-highlighter";
import { createShikiHighlighter } from "../../../packages/svelte/course/src/markdown/services/shiki-highlighter";
import { markdownService } from "../../../packages/svelte/course/src/markdown/services/markdown.svelte";

vi.mock("../../../packages/svelte/runes/src/index.svelte.ts", () => import("../../bdd/support/runes-stub.ts"));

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
});
