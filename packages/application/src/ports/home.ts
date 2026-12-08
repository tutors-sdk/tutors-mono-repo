import type { Bookmark, Home } from "@tutors/domain/home";

/**
 * The signed-in learner's home page (Rules 0076-0079, 0150-0155): progress per course, the courses
 * they teach, and their bookmarks. Whose home it is comes from the session behind the adapter,
 * never from the caller. Every call resolves null or false when the store could not be reached.
 */
export interface HomeStore {
  /** Progress in each course of the learner's profile, and which of them they teach. */
  home(): Promise<Home | null>;
  /** The learner's bookmarks, newest first. */
  bookmarks(): Promise<Bookmark[] | null>;
  /** Bookmark a learning object the course publishes; the store copies its title and type from the course. */
  addBookmark(courseId: string, loRoute: string): Promise<boolean>;
  removeBookmark(courseId: string, loRoute: string): Promise<boolean>;
}
