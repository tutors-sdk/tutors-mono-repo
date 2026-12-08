/**
 * @service Home
 * What the reader's home page shows a signed-in learner: how far they have got in each course of
 * their profile, the courses they teach, and their bookmarks (Rules 0076-0079, 0150-0155, from #332).
 * Everything goes through the HomeStore the app composed; nothing is asked for when no one is signed in.
 */
import type { Bookmark, CourseProgress } from "@tutors/domain/home";
import { adapters } from "../../adapters.ts";
import { rune, tutorsId } from "../../index.svelte.ts";
import type { CourseVisit } from "../types.ts";

/** Progression for the whole home page: none signed out, unavailable when the store does not answer. */
export type HomeProgress = { kind: "signed-out" } | { kind: "unavailable" } | { kind: "ready"; courses: Record<string, CourseProgress | null>; teaching: string[] };

/** One course card's progression: a count, "unavailable" when it could not be read, or null when not shown. */
export type CardProgress = CourseProgress | "unavailable" | null;

/** Bookmarks for the home page: null when no one is signed in, "unavailable" when the store does not answer. */
export type HomeBookmarks = Bookmark[] | "unavailable" | null;

// Initialised before a button's derived value reads it, so that value subscribes to later loads.
const list = rune<Bookmark[]>([]);

const signedIn = () => !!tutorsId.value?.login && !!adapters().home;

export const bookmarkService = {
  /** The bookmarks last loaded, newest first. */
  get bookmarks(): Bookmark[] {
    return list.value;
  },

  /** Loads the signed-in reader's bookmarks; null when the store does not answer (Rule 0150). */
  async load(): Promise<Bookmark[] | null> {
    if (!signedIn()) {
      list.value = [];
      return [];
    }
    const answer = await adapters().home!.bookmarks();
    if (!answer) return null;
    list.value = answer;
    return answer;
  },

  isBookmarked(courseId: string, loRoute: string): boolean {
    return list.value.some((b) => b.courseId === courseId && b.loRoute === loRoute);
  },

  /** Bookmarks or forgets the learning object (Rules 0151, 0152). True when the change was saved and the list refreshed. */
  async toggle(courseId: string, loRoute: string): Promise<boolean> {
    if (!signedIn()) return false;
    const home = adapters().home!;
    const ok = this.isBookmarked(courseId, loRoute) ? await home.removeBookmark(courseId, loRoute) : await home.addBookmark(courseId, loRoute);
    if (!ok) return false;
    return (await this.load()) !== null;
  }
};

/** Progression for the signed-in learner; asks for nothing when no one is signed in (Rule 0078). */
export async function loadProgress(): Promise<HomeProgress> {
  if (!signedIn()) return { kind: "signed-out" };
  const home = await adapters().home!.home();
  return home ? { kind: "ready", courses: home.courses, teaching: home.teaching ?? [] } : { kind: "unavailable" };
}

export async function loadBookmarks(): Promise<HomeBookmarks> {
  if (!signedIn()) return null;
  return (await bookmarkService.load()) ?? "unavailable";
}

export function cardProgress(progress: HomeProgress, courseId: string): CardProgress {
  if (progress.kind === "signed-out") return null;
  if (progress.kind === "unavailable") return "unavailable";
  return progress.courses[courseId] ?? "unavailable";
}

/** The visited courses the learner teaches, in profile order (Rule 0154). */
export function teachingVisits(progress: HomeProgress, visits: CourseVisit[]): CourseVisit[] {
  if (progress.kind !== "ready") return [];
  return visits.filter((v) => progress.teaching.includes(v.id));
}
