import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Course, Lab, Lo, Note, Notebook } from "@tutors/tutors-model-lib";

vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => {
  const rune = <T>(value: T) => ({ value });
  return { rune, courseProtocol: rune("https://"), currentCourse: rune(null), currentLo: rune(null), isEducator: rune(false) };
});

const { courseService, PageNotFoundError, setPageNotFoundHandler } = await import("../../../src/services/course/src/course/services/course.svelte.ts");
const { currentLo } = await import("../../../src/platform/runes/src/index.svelte.ts");

const unreachable = (async () => {
  throw new TypeError("Failed to fetch");
}) as unknown as typeof fetch;

const ID = "pages-course";
const topic = { type: "topic", route: `/topic/${ID}/topic-01` } as Lo;
const unit = { type: "unit", route: `/topic/${ID}` } as Lo;
const nestedUnit = { type: "unit", route: `/topic/${ID}/topic-01/unit-1` } as Lo;
const note = { type: "note", route: `/note/${ID}/topic-01/Ünit/note-1`, contentMd: "Hello" } as Note;
const video = { type: "video", route: `/video/${ID}/topic-01/talk-1/abc?t=5` } as unknown as Lo;
const lab = { type: "lab", route: `/lab/${ID}/topic-01/book-1`, los: [{ shortTitle: "01", title: "# One", contentMd: "Step one" }] } as unknown as Lab;
const notebook = { type: "notebook", route: `/notebook/${ID}/nb`, cells: [{ cellType: "markdown", source: "Hello", outputs: [] }] } as unknown as Notebook;
const course = {
  courseId: ID,
  courseUrl: "example.invalid",
  loIndex: new Map([topic, unit, nestedUnit, note, video, lab, notebook].map((lo) => [lo.route, lo])),
  topicIndex: new Map([[topic.route, topic]]),
  wallMap: new Map([["note", [note]]])
} as unknown as Course;

const missing = (route: string) => ({ name: "PageNotFoundError", message: "The course has no page at this address", courseId: ID, route });

beforeEach(() => {
  courseService.courses.set(ID, course);
  courseService.labs.clear();
  courseService.notes.clear();
  courseService.notebooks.clear();
  currentLo.value = null;
});

afterEach(() => {
  courseService.courses.delete(ID);
  setPageNotFoundHandler((error) => {
    throw error;
  });
});

describe("courseService: a page the course does not have (Rule 0970)", () => {
  it.each([
    ["readTopic", `/topic/${ID}/gone`],
    ["readTopic", `/topic/${ID}/topic-01/gone`],
    ["readLo", `/note/${ID}/gone`],
    ["readLo", `/note/${ID}/%E0%A4%A`],
    ["readLab", `/lab/${ID}/topic-01/book-gone`],
    ["readLab", `/lab/${ID}/topic-01/book-gone/01`],
    ["readLab", `/lab/${ID}/topic-01/book-1/Gone`],
    ["readNotebook", `/notebook/${ID}/gone`],
    ["readNotebook", note.route]
  ] as const)("%s fails for %s, keeping the address that was asked for", async (method, route) => {
    const failure = await courseService[method](ID, route, unreachable).then(
      () => undefined,
      (error) => error
    );
    expect(failure).toBeInstanceOf(PageNotFoundError);
    expect(failure).toMatchObject(missing(route));
    expect(currentLo.value).toBe(course);
  });

  it("does not open another kind of page as a lab", async () => {
    const book = { type: "note", route: `/lab/${ID}/book-note`, contentMd: "" } as Note;
    course.loIndex.set(book.route, book);
    await expect(courseService.readLab(ID, book.route, unreachable)).rejects.toMatchObject(missing(book.route));
    course.loIndex.delete(book.route);
  });

  it("hands the failure to the app's handler, so the app can raise its own 404", async () => {
    const appError = { status: 404 };
    const handler = vi.fn((): never => {
      throw appError;
    });
    setPageNotFoundHandler(handler);
    await expect(courseService.readLo(ID, `/note/${ID}/gone`, unreachable)).rejects.toBe(appError);
    expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(missing(`/note/${ID}/gone`)));
  });
});

describe("courseService: a page the course has", () => {
  it("opens a topic, and the course page for a unit or for the course's own address", async () => {
    expect(await courseService.readTopic(ID, topic.route, unreachable)).toBe(topic);
    expect(currentLo.value).toBe(topic);
    expect(await courseService.readTopic(ID, unit.route, unreachable)).toBe(course);
    expect(await courseService.readTopic(ID, nestedUnit.route, unreachable)).toBe(course);
    expect(await courseService.readTopic(ID, "/topic/another-form-of-the-id/", unreachable)).toBe(course);
  });

  it.each([
    ["as the course has it", note.route, note],
    ["encoded by the browser", encodeURI(note.route), note],
    ["under another form of the course's id", note.route.replace(ID, `${ID}.netlify.app`), note],
    ["encoded, under another form of the id", encodeURI(note.route.replace(ID, `${ID}.netlify.app`)), note],
    ["with a query the page does not have", `${note.route}?utm=1`, note],
    ["with a query that is part of it", video.route, video]
  ])("finds a page by its address %s", async (_case, route, lo) => {
    expect(await courseService.readLo(ID, route, unreachable)).toBe(lo);
    expect(currentLo.value).toBe(lo);
  });

  it("opens a lab and its steps as one lab", async () => {
    const live = await courseService.readLab(ID, lab.route, unreachable);
    expect(live.lab).toBe(lab);
    expect(await courseService.readLab(ID, `${lab.route}/01`, unreachable)).toBe(live);
    expect(currentLo.value).toBe(lab);
  });

  it("converts a note once and keeps it", async () => {
    await courseService.readLo(ID, note.route, unreachable);
    expect(note.contentHtml).toContain("Hello");
    expect(courseService.notes.get(note.route)).toBe(note);
    note.contentHtml = "kept";
    await courseService.readLo(ID, note.route, unreachable);
    expect(note.contentHtml).toBe("kept");
  });

  it("lists a wall, and nothing for a wall the course does not have", async () => {
    expect(await courseService.readWall(ID, "note", unreachable)).toEqual([note]);
    expect(await courseService.readWall(ID, "talk", unreachable)).toEqual([]);
  });
});
