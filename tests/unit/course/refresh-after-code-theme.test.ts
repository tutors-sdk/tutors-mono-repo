import { describe, expect, it, vi } from "vitest";
import type { Course, Lab, Note, Notebook } from "@tutors/tutors-model-lib";

/**
 * Choosing a code style redraws every lab, note and notebook the reader has kept (refreshAllLabs, from
 * CodeThemeSwitcher). A lab or note keeps its markdown with the course host already written into its links,
 * so it is redrawn as a refresh; a notebook keeps its cells as the course has them, so it is converted in
 * full again, or its pictures, archives and in-course links would lose the host.
 */
vi.mock("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts", () => {
  const rune = <T>(value: T) => ({ value });
  return { rune, courseProtocol: rune("https://"), currentCourse: rune(null), currentLo: rune(null), isEducator: rune(false) };
});

const { courseService } = await import("../../../packages/adapters/driving/svelte-state/src/course/services/course.svelte.ts");
const { currentCourse } = await import("../../../packages/adapters/driving/svelte-state/src/index.svelte.ts");

const unreachable = (async () => {
  throw new TypeError("Failed to fetch");
}) as unknown as typeof fetch;

describe("courseService.refreshAllLabs", () => {
  it("keeps every picture pointing once at the course host", async () => {
    const picture = "![diagram](img/diagram.png)";
    const labRoute = "/lab/content-course/topic/book-1";
    const lab = { type: "lab", route: labRoute, los: [{ shortTitle: "01", title: "# One", contentMd: picture }] } as unknown as Lab;
    const note = { type: "note", route: "/note/content-course/topic/note-1", contentMd: picture } as Note;
    const notebook = { type: "notebook", route: "/notebook/content-course/nb", cells: [{ cellType: "markdown", source: picture, outputs: [] }] } as unknown as Notebook;
    const course = { courseId: "content-course", courseUrl: "example.invalid", loIndex: new Map([lab, note, notebook].map((lo) => [lo.route, lo])) } as unknown as Course;
    courseService.courses.set(course.courseId, course);
    currentCourse.value = course;
    await courseService.readLab(course.courseId, labRoute, unreachable);
    await courseService.readLo(course.courseId, note.route, unreachable);
    await courseService.readNotebook(course.courseId, notebook.route, unreachable);
    const cell = (notebook as unknown as { cells: { sourceHtml: string }[] }).cells[0];
    expect(cell.sourceHtml).toContain('src="https://example.invalid/nb/img/diagram.png"');

    courseService.refreshAllLabs();

    expect(lab.los[0].contentHtml).toContain('src="https://example.invalid/topic/book-1/img/diagram.png"');
    expect(note.contentHtml).toContain('src="https://example.invalid/topic/note-1/img/diagram.png"');
    expect(cell.sourceHtml).toContain('src="https://example.invalid/nb/img/diagram.png"');
  });

  it("redraws a notebook against its own course after the reader has moved to another", async () => {
    const picture = "![diagram](img/diagram.png)";
    const notebook = { type: "notebook", route: "/notebook/course-a/nb", cells: [{ cellType: "markdown", source: picture, outputs: [] }] } as unknown as Notebook;
    const courseA = { courseId: "course-a", courseUrl: "course-a.example.invalid", loIndex: new Map([[notebook.route, notebook]]) } as unknown as Course;
    const courseB = { courseId: "course-b", courseUrl: "course-b.example.invalid", loIndex: new Map() } as unknown as Course;
    courseService.courses.set(courseA.courseId, courseA);
    courseService.courses.set(courseB.courseId, courseB);
    await courseService.readNotebook(courseA.courseId, notebook.route, unreachable);
    currentCourse.value = courseB;

    courseService.refreshAllLabs();

    const cell = (notebook as unknown as { cells: { sourceHtml: string }[] }).cells[0];
    expect(cell.sourceHtml).toContain('src="https://course-a.example.invalid/nb/img/diagram.png"');
  });
});
