import type { IdentityClient } from "@tutors/identity";
import type { Course, IconType, TutorsId } from "@tutors/tutors-model-lib";

export type ConnectUser = Pick<TutorsId, "login" | "name" | "email" | "image">;

/**
 * Record of a user's interaction with a course
 */
export type CourseVisit = {
  id: string;
  title: string;
  img?: string;
  icon?: IconType;
  lastVisit: string;
  credits: string;
  visits?: number;
  private?: boolean;
  favourite?: boolean;
};

/**
 * Service for managing user profile data and course interactions
 */
export interface ProfileStore {
  /** List of courses visited by user */
  courseVisits: CourseVisit[];

  reload(): void | Promise<void>;
  save(): void | Promise<void>;
  logCourseVisit(course: Course): void | Promise<void>;
  favouriteCourse(courseId: string): void | Promise<void>;
  unfavouriteCourse(courseId: string): void | Promise<void>;
  deleteCourseVisit(courseId: string): void | Promise<void>;
  getCourseVisits(): Promise<CourseVisit[]>;
}

/**
 * Service for managing user authentication and course access
 */
export interface TutorsConnectService {
  profile: ProfileStore;
  identityClient: IdentityClient | null;
  intervalId: any;
  anonMode: boolean;

  connect(redirectStr: string): Promise<void>;
  reconnect(user: ConnectUser): Promise<void>;
  disconnect(redirectStr: string): Promise<void>;
  toggleShare(): void;
  /** Persists sentiment locally and, when signed in, in tutors-connect-users. */
  updateSentiment(sentiment: string): Promise<void>;

  courseVisit(course: Course): void;
  deleteCourseVisit(courseId: string): Promise<void>;
  getCourseVisits(): Promise<CourseVisit[]>;
  favouriteCourse(courseId: string): Promise<void>;
  unfavouriteCourse(courseId: string): Promise<void>;

  /** Last page and learner, independent of sharing and sentiment. */
  lastPageView: string;
  /** Last presence state, including the sharing preference and sentiment. */
  lastLearningEvent: string;
  /** Set by {@link TutorsConnectService.navigated}; makes the next learning event report. */
  pendingNavigation: boolean;
  /** True from {@link TutorsConnectService.navigating} until {@link TutorsConnectService.navigated}; no learning event reports meanwhile. */
  navigationInFlight: boolean;
  /** Number of the latest navigation that changes page, so a stale cancellation releases nothing. */
  navigationAttempt: number;
  /** Tells the service a navigation from one path to another has started, so nothing is reported until it lands. */
  navigating(from?: string, to?: string): number;
  /** Releases the hold {@link TutorsConnectService.navigating} set, when that navigation was cancelled. */
  navigationAbandoned(attempt: number): void;
  /** Tells the service the student arrived at a page, so the next report is a genuine page load; a same-path arrival is not one. */
  navigated(from?: string, to?: string): void;
  learningEvent(params: Record<string, string>): void;
  startTimer(): void;
  stopTimer(): void;

  checkWhiteList(): void;
}
