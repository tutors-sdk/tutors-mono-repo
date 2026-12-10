import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Course, Notebook } from "@tutors/tutors-model-lib";

/**
 * A notebook is converted when it is opened, not when its course loads, so the course service
 * loads the code highlighter there too, and only for a notebook with code in it (Rule 0795,
 * issue #625). Each test imports the service afresh: once loaded, the highlighter stays loaded.
 */
vi.mock("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts", () => {
  const rune = <T>(value: T) => ({ value });
  return { rune, courseProtocol: rune("https://"), currentCourse: rune(null), currentLo: rune(null), isEducator: rune(false) };
});

const route = "/notebook/nb-course/example";
const unreachable = (async () => {
  throw new TypeError("Failed to fetch");
}) as unknown as typeof fetch;

async function openNotebook(method: "readNotebook" | "readLo", cells: { cellType: string; source: string }[]) {
  // The reader's own composition, built afresh with the modules: its renderer is the one that loads the highlighter.
  (await import("../../support/reader-adapters.ts")).anonymousReader();
  const { courseService } = await import("../../../packages/adapters/driving/svelte-state/src/course/services/course.svelte.ts");
  const { codeHighlighterRequested } = await import("../../../packages/adapters/driven/render-markdown/src/shiki.ts");
  const notebook = { type: "notebook", route, kernelLanguage: "python", cells: cells.map((cell) => ({ ...cell, outputs: [] })) } as unknown as Notebook;
  const course = { courseId: "nb-course", courseUrl: "example.invalid", loIndex: new Map([[route, notebook]]) } as unknown as Course;
  courseService.courses.set(course.courseId, course);
  await courseService[method](course.courseId, route, unreachable);
  return { html: (notebook as unknown as { cells: { sourceHtml: string }[] }).cells.map((cell) => cell.sourceHtml).join(""), requested: codeHighlighterRequested() };
}

describe.each(["readNotebook", "readLo"] as const)("%s", (method) => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("highlights a notebook's code cell", async () => {
    const { html, requested } = await openNotebook(method, [{ cellType: "code", source: "print(1)" }]);
    expect(requested).toBe(true);
    expect(html).toContain('<pre class="shiki ayu-dark"');
  });

  it("highlights code fenced in a notebook's markdown cell", async () => {
    const { html } = await openNotebook(method, [{ cellType: "markdown", source: "```python\nprint(1)\n```" }]);
    expect(html).toContain('<pre class="shiki ayu-dark"');
  });

  it("does not load the highlighter for a notebook with no code", async () => {
    const { html, requested } = await openNotebook(method, [{ cellType: "markdown", source: "## Exercise" }, { cellType: "raw", source: "```python" }]);
    expect(requested).toBe(false);
    expect(html).toContain("<h2");
  });
});
