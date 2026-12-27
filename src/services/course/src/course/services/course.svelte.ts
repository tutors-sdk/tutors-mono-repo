/**
 * Core service for managing course content and navigation.
 * Handles course loading, caching, and content transformation.
 */

import { loadMath, mayContainMath, type Lo, type Course, type Lab, type Note, type Notebook } from "@tutors/tutors-model-lib";
import { LiveLab } from "./live-lab.ts";
import { LiveNotebook } from "./live-notebook.ts";
import { markdownService } from "../../markdown/index.ts";
import { loadCodeHighlighter, mayContainCode, notebookMayContainCode } from "../../markdown/services/code-highlighter.ts";
import { courseProtocol, currentCourse, currentLo, rune, isEducator } from "@tutors/runes";
import type { CourseService, LabService, NotebookService } from "../types.ts";
import { courseProtocolOf, decorateCourseTree, determineCourseUrl } from "./lo-tree.ts";
import log, { serializeError, withTimeout } from "@tutors/logger";

/** A course whose tutors.json is not there: the host answered 404. */
export class CourseNotFoundError extends Error {
  constructor(
    readonly courseId: string,
    readonly courseUrl: string
  ) {
    super("Fetch failed with status 404");
    this.name = "CourseNotFoundError";
  }
}

let courseNotFound: (error: CourseNotFoundError) => never = (error) => {
  throw error;
};

let courseUnreachable: (cause: TypeError) => never = (cause) => {
  throw cause;
};

/**
 * An app sets this to `(e) => error(404, ...)` so a missing course renders as "Page Not Found".
 * The app has to supply it: SvelteKit recognises an expected error with `instanceof`, and this
 * package does not resolve the same copy of SvelteKit as the app does.
 * Left unset, a missing course is an unexpected error, which SvelteKit renders as a 500.
 */
export function setCourseNotFoundHandler(handler: (error: CourseNotFoundError) => never): void {
  courseNotFound = handler;
}

/**
 * A browser reports a host that does not exist, and a 404 sent without CORS headers (Netlify's,
 * for an unknown site), as a TypeError with no status: the same TypeError as being offline. The
 * service logs it and lets it propagate; an app that would rather show "Page Not Found" for it
 * than an unexpected error sets this, as it does setCourseNotFoundHandler.
 */
export function setCourseUnreachableHandler(handler: (cause: TypeError) => never): void {
  courseUnreachable = handler;
}

/** An address inside a course that exists, for a page the course does not have. */
export class PageNotFoundError extends Error {
  constructor(
    readonly courseId: string,
    readonly route: string
  ) {
    super("The course has no page at this address");
    this.name = "PageNotFoundError";
  }
}

let pageNotFound: (error: PageNotFoundError) => never = (error) => {
  throw error;
};

/** An app sets this to render a page the course does not have as "Page Not Found", as it does setCourseNotFoundHandler. */
export function setPageNotFoundHandler(handler: (error: PageNotFoundError) => never): void {
  pageNotFound = handler;
}

function decoded(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/**
 * The learning object at an address. The browser gives the address encoded, and with whichever form of the
 * course's id the link used; the index holds it unencoded, under the course's one id. A query is part of a
 * video's address, so it is dropped only when nothing matches with it.
 */
function findLo(course: Course, address: string): Lo | undefined {
  for (const path of [address, address.split("?")[0]]) {
    const [, type, , ...rest] = path.split("/");
    const canonical = ["", type, course.courseId, ...rest].join("/");
    for (const route of [path, canonical, decoded(path), decoded(canonical)]) {
      const lo = course.loIndex.get(route);
      if (lo) return lo;
    }
  }
  return undefined;
}

/** How long the course host has to answer for tutors.json before the reader gives up on it (Rule 0614). */
export const COURSE_FETCH_TIMEOUT_MS = 15_000;

let courseTimedOut: (cause: DOMException) => never = (cause) => {
  throw cause;
};

/**
 * A course host that accepts the connection and never answers would otherwise leave the page loading for as long as
 * the browser keeps the request open. The service aborts the fetch after COURSE_FETCH_TIMEOUT_MS, logs it, and calls
 * this with the `TimeoutError`; an app sets it to render an error page that says so, as it does setCourseNotFoundHandler.
 */
export function setCourseTimedOutHandler(handler: (cause: DOMException) => never): void {
  courseTimedOut = handler;
}

const isTimeout = (cause: unknown): cause is DOMException => cause instanceof DOMException && cause.name === "TimeoutError";

/**
 * One fixed message per failure, with what varies in fields: log collectors (and the release
 * harness) group and diff lines by message, so the course and URL must not be baked into it.
 * `error` and `stack` are always present so the line's key set does not depend on the cause.
 */
function logCourseFetchFailure(courseId: string, url: string, cause?: unknown): void {
  log.error("Error fetching course", {
    courseId,
    url,
    ...(cause === undefined ? { error: null, stack: null } : serializeError(cause))
  });
}

export const courseService: CourseService = {
  /** Cache of loaded courses indexed by courseId */
  courses: new Map<string, Course>(),
  /** Cache of live lab instances indexed by labId */
  labs: new Map<string, LiveLab>(),
  /** Cache of processed notes indexed by noteId */
  notes: new Map<string, Note>(),
  /** Cache of live notebook instances indexed by notebookId */
  notebooks: new Map<string, LiveNotebook>(),
  /** Current course URL */
  courseUrl: rune(""),

  /**
   * Fetches and caches a course by ID. Handles both direct URLs and Netlify domains.
   * @param courseId - Course identifier
   * @param fetchFunction - Fetch implementation for HTTP requests
   * @returns Promise resolving to the loaded Course
   */
  async getOrLoadCourse(courseId: string, fetchFunction: typeof fetch): Promise<Course> {
    // Normalize before the cache lookup, so every form of one course's address shares one entry.
    const { courseId: normalizedCourseId, courseUrl, protocol } = determineCourseUrl(courseId);
    courseId = normalizedCourseId;
    let course = this.courses.get(courseId);

    if (!course) {
      const url = `${protocol}${courseUrl}/tutors.json`;
      const response = await withTimeout(fetchFunction, COURSE_FETCH_TIMEOUT_MS)(url).catch((cause: unknown) => {
        logCourseFetchFailure(courseId, url, cause);
        if (isTimeout(cause)) courseTimedOut(cause);
        if (cause instanceof TypeError) courseUnreachable(cause);
        throw cause;
      });
      if (response.status === 404) {
        logCourseFetchFailure(courseId, url);
        return courseNotFound(new CourseNotFoundError(courseId, courseUrl));
      }

      try {
        if (!response.ok) {
          throw new Error(`Fetch failed with status ${response.status}`);
        }
        const text = await response.text().catch((cause: unknown) => {
          // The host answered the headers and then stalled on the body: the same timeout, met later.
          if (isTimeout(cause)) courseTimedOut(cause);
          throw cause;
        });
        // KaTeX is loaded on demand; every later conversion of this course is synchronous, so load it before any.
        if (mayContainMath(text)) await loadMath();
        // Shiki likewise, for a course with a fenced code block (Rule 0795).
        if (mayContainCode(text)) await loadCodeHighlighter();
        course = JSON.parse(text) as Course;
        decorateCourseTree(course, courseId, courseUrl, protocol);
        this.courses.set(courseId, course);
      } catch (error) {
        logCourseFetchFailure(courseId, url, error);
        throw error;
      }
    }

    return course;
  },

  /**
   * Loads a course and updates global state
   * @param courseId - Course identifier
   * @param fetchFunction - Fetch implementation
   * @returns Promise resolving to the loaded Course
   */
  async readCourse(courseId: string, fetchFunction: typeof fetch): Promise<Course> {
    const course = await this.getOrLoadCourse(courseId, fetchFunction);
    this.courseUrl.value = course.courseUrl;
    // Set on every selection, cache hits included, so a course viewed earlier cannot leave its protocol behind.
    courseProtocol.value = courseProtocolOf(course);
    currentCourse.value = course;
    currentLo.value = course;
    return course;
  },

  /**
   * Loads a topic from a course and updates current learning object
   * @param courseId - Course identifier
   * @param topicId - Topic identifier
   * @param fetchFunction - Fetch implementation
   * @returns Promise resolving to the topic
   */
  async readTopic(courseId: string, topicId: string, fetchFunction: typeof fetch): Promise<Lo> {
    const course = await this.readCourse(courseId, fetchFunction);
    const lo = findLo(course, topicId);
    const topic = lo && course.topicIndex.get(lo.route);
    if (topic) {
      currentLo.value = topic;
      return topic;
    }
    // The generator gives a unit at the top of the course the address /topic/<course id>: that is the course page.
    if (lo || topicId.split("/").filter(Boolean).length <= 2) return course;
    return pageNotFound(new PageNotFoundError(course.courseId, topicId));
  },

  /**
   * Creates or retrieves a LiveLab instance for a lab
   * @param courseId - Course identifier
   * @param labId - Lab identifier
   * @param fetchFunction - Fetch implementation
   * @returns Promise resolving to LiveLab instance
   */
  async readLab(courseId: string, labId: string, fetchFunction: typeof fetch): Promise<LabService> {
    const course = await this.readCourse(courseId, fetchFunction);

    const address = labId;
    const lastSegment = labId.substring(labId.lastIndexOf("/") + 1);
    if (!lastSegment.startsWith("book")) {
      labId = labId.slice(0, labId.lastIndexOf("/"));
    }

    let liveLab = this.labs.get(labId);
    if (!liveLab) {
      const lab = findLo(course, labId) as Lab | undefined;
      if (lab?.type !== "lab") return pageNotFound(new PageNotFoundError(course.courseId, address));
      markdownService.convertLabToHtml(course, lab);
      liveLab = new LiveLab(course, lab, labId);
      this.labs.set(labId, liveLab);
    }
    if (labId !== address && !liveLab.steps.includes(lastSegment)) return pageNotFound(new PageNotFoundError(course.courseId, address));

    currentLo.value = liveLab.lab;
    return liveLab;
  },

  /**
   * Reads and caches a notebook, creating a LiveNotebook instance
   * @param courseId - Course identifier
   * @param notebookId - Notebook path/identifier
   * @param fetchFunction - Fetch implementation for HTTP requests
   * @returns Promise resolving to the LiveNotebook instance
   */
  async readNotebook(courseId: string, notebookId: string, fetchFunction: typeof fetch): Promise<NotebookService> {
    const course = await this.readCourse(courseId, fetchFunction);

    let liveNotebook = this.notebooks.get(notebookId);
    if (!liveNotebook) {
      const notebook = findLo(course, notebookId) as Notebook | undefined;
      if (notebook?.type !== "notebook") return pageNotFound(new PageNotFoundError(course.courseId, notebookId));
      // A notebook's code cells are rendered as fenced blocks.
      if (notebookMayContainCode(notebook as never)) await loadCodeHighlighter();
      markdownService.convertNotebookToHtml(course, notebook);
      liveNotebook = new LiveNotebook(course, notebook, notebookId);
      this.notebooks.set(notebookId, liveNotebook);
    }

    currentLo.value = liveNotebook.notebook;
    return liveNotebook;
  },

  /**
   * Retrieves all learning objects of a specific type from a course
   * @param courseId - Course identifier
   * @param type - Type of learning objects to retrieve
   * @param fetchFunction - Fetch implementation
   * @returns Promise resolving to array of learning objects
   */
  async readWall(courseId: string, type: string, fetchFunction: typeof fetch): Promise<Lo[]> {
    const course = await this.readCourse(courseId, fetchFunction);
    const wall = course.wallMap?.get(type);
    return wall ?? [];
  },

  /**
   * Loads a specific learning object and processes it if needed
   * @param courseId - Course identifier
   * @param loId - Learning object identifier
   * @param fetchFunction - Fetch implementation
   * @returns Promise resolving to the learning object
   */
  async readLo(courseId: string, loId: string, fetchFunction: typeof fetch): Promise<Lo> {
    const course = await this.readCourse(courseId, fetchFunction);
    const lo = findLo(course, loId);
    if (!lo) return pageNotFound(new PageNotFoundError(course.courseId, loId));
    currentLo.value = lo;
    if (lo.type === "note") {
      if (!this.notes.has(loId)) {
        markdownService.convertNoteToHtml(course, lo as Note);
        this.notes.set(loId, lo as Note);
      }
    }
    if (lo.type === "notebook") {
      if (!this.notebooks.has(loId)) {
        // A notebook's code cells are rendered as fenced blocks.
        if (notebookMayContainCode(lo as never)) await loadCodeHighlighter();
        markdownService.convertNotebookToHtml(course, lo);
        const liveNotebook = new LiveNotebook(course, lo as Notebook, loId);
        this.notebooks.set(loId, liveNotebook);
      }
    }
    // A quiz needs no processing here: its renderer splits the quiz definition
    // out of contentMd and converts the surrounding prose itself.
    return lo;
  },

  /**
   * Refreshes all cached labs and notes, forcing markdown to HTML reconversion
   */
  refreshAllLabs() {
    for (const liveLab of this.labs.values()) {
      markdownService.convertLabToHtml(liveLab.course, liveLab.lab, true);
      liveLab.convertMdToHtml();
      liveLab.refreshStep();
    }
    for (const note of this.notes.values()) {
      markdownService.convertNoteToHtml(currentCourse.value!, note, true);
    }
    for (const liveNotebook of this.notebooks.values()) {
      // A notebook's cells keep the course's own relative links (only their HTML has the host written in), so unlike
      // a lab or note it is converted in full again, against its own course (the reader may have moved to another since);
      // converting it as a refresh would leave its pictures relative.
      markdownService.convertNotebookToHtml(liveNotebook.course, liveNotebook.notebook);
      liveNotebook.refreshNav();
    }
  }
};
