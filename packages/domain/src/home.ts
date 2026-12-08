/**
 * The reader's home page: how far a signed-in learner has got in each course of their profile, where
 * to continue, and the learning objects they bookmarked (Rules 0076-0079, 0150-0155, from PR #332).
 * Pure rules over a course's published tree and the learner's records; the reads are the server's.
 */

/** The most courses one home page reports on; a profile past this lists its most recent first. */
export const MAX_HOME_COURSES = 50;

/** The most bookmarks one reader keeps; a bookmark past this is refused rather than dropping an old one. */
export const MAX_BOOKMARKS = 200;

/** A page the reader opens for a course, as its published tutors.json names it. */
export interface PublishedLo {
  route: string;
  title: string;
  type: string;
  /** Exact published lab-step routes, counted toward their parent lab. */
  steps?: string[];
}

/** How many of a course's pages the learner has opened, and the page to continue from. */
export interface CourseProgress {
  opened: number;
  total: number;
  continueAt: { route: string; title: string } | null;
}

/** A learning object a signed-in reader saved to find again from the home page. */
export interface Bookmark {
  courseId: string;
  loRoute: string;
  title: string;
  loType: string;
  createdAt: string;
}

/** What the home page shows a signed-in learner: progress per course (null when unreadable) and the courses they teach. */
export interface Home {
  courses: Record<string, CourseProgress | null>;
  teaching: string[];
}

/** One learning record, as far as progress cares. */
export interface VisitedLo {
  course_id: string;
  lo_id: string;
  date_last_accessed: string | null;
}

/** Containers, lab steps, topic-page panels, inline podcasts and links out: learning objects the reader does not open as a page of their own. */
const NOT_A_PAGE = new Set(["course", "topic", "unit", "side", "step", "panelnote", "paneltalk", "panelvideo", "podcast", "web", "github", "archive"]);

/**
 * The route as a path of the reader beneath `/<type>/<courseId>`, or null. A course's tutors.json is not
 * trusted to name a safe URL: a scheme, an escape or a protocol-relative path could leave the reader or run script.
 */
export function readerRoute(route: string, courseId: string): string | null {
  // The same normalising the reader's model applies: a leading "#" becomes "/", a trailing "/" is dropped.
  let path = route.replaceAll("{{COURSEURL}}", courseId).replace(/^#/, "/");
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const [, type, id, ...rest] = path.split("/");
  if (!path.startsWith("/") || !/^[a-z]+$/.test(type ?? "") || id !== courseId) return null;
  if (/[\\\s:%?#]/.test(path) || rest.some((segment) => segment === "" || segment === "." || segment === "..")) return null;
  return path;
}

type RawLo = { type?: unknown; route?: unknown; title?: unknown; los?: unknown };

/** The pages a published course tree opens, in course order; lab steps sit beneath their lab. */
export function publishedPages(courseId: string, los: unknown, out: PublishedLo[] = []): PublishedLo[] {
  if (!Array.isArray(los)) return out;
  for (const lo of los as RawLo[]) {
    if (!lo || typeof lo !== "object") continue;
    const route = typeof lo.route === "string" ? readerRoute(lo.route, courseId) : null;
    if (typeof lo.type === "string" && route && !NOT_A_PAGE.has(lo.type)) {
      const page: PublishedLo = { route, title: typeof lo.title === "string" ? lo.title : "", type: lo.type };
      if (lo.type === "lab" && Array.isArray(lo.los)) {
        page.steps = (lo.los as RawLo[]).map((step) => (typeof step?.route === "string" ? readerRoute(step.route, courseId) : null)).filter((step): step is string => step !== null);
      }
      out.push(page);
    }
    // Lab steps sit beneath their lab, and a unit's or side's pages beneath it.
    if (lo.type !== "lab") publishedPages(courseId, lo.los, out);
  }
  return out;
}

/** The course ids in a profile, most recently visited first, valid and without repeats. */
export function homeCourseIds<Id extends string>(visits: unknown[], isCourseId: (id: unknown) => Id | null): Id[] {
  const dated = visits
    .map((v) => v as { id?: unknown; lastVisit?: unknown })
    .map((v) => ({ id: isCourseId(v?.id), at: typeof v?.lastVisit === "string" ? v.lastVisit : "" }))
    .filter((v): v is { id: Id; at: string } => v.id !== null)
    .sort((a, b) => b.at.localeCompare(a.at));
  return [...new Set(dated.map((v) => v.id))].slice(0, MAX_HOME_COURSES);
}

/** Match a published page or one of its published lab steps, never an arbitrary descendant. */
export function publishedOwner(los: readonly PublishedLo[], loId: string): PublishedLo | undefined {
  return los.find((lo) => loId === lo.route || lo.steps?.includes(loId));
}

/** Rules 0076 and 0077: how many of the course's pages the records open, and where to continue. */
export function courseProgress(los: readonly PublishedLo[], records: readonly VisitedLo[]): CourseProgress {
  const opened = new Set<string>();
  let latest: { record: VisitedLo; lo: PublishedLo } | undefined;
  for (const record of records) {
    const lo = publishedOwner(los, record.lo_id);
    if (!lo) continue;
    opened.add(lo.route);
    if (!latest || (record.date_last_accessed ?? "") > (latest.record.date_last_accessed ?? "")) latest = { record, lo };
  }
  return { opened: opened.size, total: los.length, continueAt: latest ? { route: latest.record.lo_id, title: latest.lo.title } : null };
}
