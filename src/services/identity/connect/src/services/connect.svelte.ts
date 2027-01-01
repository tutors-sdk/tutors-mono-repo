/**
 * Authentication and user connection management service.
 * Handles user authentication, course access, analytics tracking, and presence management.
 * Supports both authenticated and anonymous modes.
 */

import { browser } from "$app/env";
import { goto } from "$app/navigation";
import type { Course } from "@tutors/tutors-model-lib";

import { analyticsService, presenceService, secondScreen } from "@tutors/community";
import * as env from "$app/env/public";

import { currentCourse, currentLo, tutorsId, isEducator } from "@tutors/runes";
import { rbacService } from "@tutors/rbac";
import { localStorageProfile } from "./localStorageProfile.ts";

import { updateCourseList } from "../utils/allCourseAccess.ts";
import { type ConnectUser, type CourseVisit, type TutorsConnectService } from "../types.ts";
import { supabaseProfile } from "./supabaseProfile.svelte.ts";
import {
  addOrUpdateStudent,
  getTutorsConnectUserOnlineStatus,
  getTutorsConnectUserSentiment,
  updateTutorsConnectUserOnlineStatus,
  updateTutorsConnectUserSentiment
} from "@tutors/community/utils/supabase-client";
import log from "@tutors/logger";

/** Global anonymous mode flag, controlled by environment variable */
let anonMode = false;

/** Global flag to disable analytics in case of database issues*/
export const analyticsEnabled: boolean = true;

if (env.PUBLIC_ANON_MODE === "TRUE") {
  anonMode = true;
}

export const tutorsConnectService: TutorsConnectService = {
  /** Active user profile implementation */
  profile: localStorageProfile,
  identityClient: null,
  /** Timer ID for analytics updates */
  intervalId: null,
  /** Local anonymous mode flag */
  anonMode: false,

  /**
   * Initiates GitHub OAuth authentication flow
   * @param redirectStr - URL to redirect to after successful authentication
   * @returns Promise from auth provider
   */
  async connect(redirectStr: string) {
    if (!this.identityClient) throw new Error("Identity client is not configured");
    return this.identityClient.signIn(redirectStr);
  },

  /**
   * Re-establishes user session and connections
   * Switches to Supabase profile and handles course redirects
   * @param user - User identity to reconnect
   */

  async reconnect(user: ConnectUser) {
    if (anonMode) return;
    if (user) {
      this.profile = supabaseProfile;
      // Nothing is shared until the student's setting is known: the first page after sign-in would otherwise
      // report a student who turned sharing off while their setting loads (Rule 0896).
      tutorsId.value = { ...user, share: "false", sentiment: "neutral" };
      tutorsId.value.sentiment! = (await getTutorsConnectUserSentiment(user.login)) ?? "neutral";
      const stored = await getTutorsConnectUserOnlineStatus(user.login);
      if (browser) {
        // Sharing is on unless the student turned it off, in this browser or in the setting stored with their
        // profile, which follows them to a new browser (Rule 0897).
        localStorage.share = stored === "offline" || localStorage.share === "false" ? "false" : "true";
        tutorsId.value.share = localStorage.share;
        // Saved once the setting is decided: saving the placeholder would store "offline" for every student.
        addOrUpdateStudent(tutorsId.value).catch((err) => log.error("Failed to update student record:", err));
        if (localStorage.loginCourse) {
          const courseId = localStorage.loginCourse;
          localStorage.removeItem("loginCourse");
          void goto(`/course/${courseId}`);
        }
        if (currentCourse.value && tutorsId.value.share === "true" && secondScreen.reportsPresence()) {
          void presenceService.startCourseRoster(currentCourse.value.courseId);
        }
      }
    }
  },

  /**
   * Terminates user session
   * @param redirectStr - URL to redirect to after logout
   */
  async disconnect(redirectStr: string) {
    if (!this.identityClient) throw new Error("Identity client is not configured");
    return this.identityClient.signOut(redirectStr);
  },

  /**
   * Toggles user's content sharing preference
   * Updates both local storage and current session
   */
  toggleShare() {
    if (tutorsId.value && browser) {
      if (tutorsId.value.share === "true") {
        localStorage.share = tutorsId.value.share = "false";
      } else {
        localStorage.share = tutorsId.value.share = "true";
      }
      const login = tutorsId.value.login;
      if (tutorsId.value.share === "true" && login && currentCourse.value) {
        void presenceService.startCourseRoster(currentCourse.value.courseId);
      } else {
        presenceService.stopPresenceListener();
      }
      if (login && !anonMode) {
        const onlineStatus = tutorsId.value.share === "true" ? "online" : "offline";
        void updateTutorsConnectUserOnlineStatus(login, onlineStatus).catch((err) => log.error("Failed to update online status:", err));
      }
    }
  },

  async updateSentiment(sentiment: string) {
    const s = sentiment;
    if (browser) {
      localStorage.sentiment = s;
    }
    if (anonMode) return;
    if (tutorsId.value) {
      tutorsId.value = { ...tutorsId.value, sentiment: s };
    }
    const login = tutorsId.value?.login;
    if (login) {
      await updateTutorsConnectUserSentiment(login, s);
    }
  },

  /**
   * Records a course visit and manages associated services
   * Handles auth redirects for protected courses
   * @param course - Course being visited
   */
  courseVisit(course: Course) {
    // Locks gate what students can see, so they must load even in anonymous mode -
    // otherwise `locksLoaded` never becomes true and the course renders empty.
    if (course.hasEnrollment) {
      void rbacService.loadContentLocks(course.courseId);
    } else {
      rbacService.clear();
    }
    if (anonMode) return;
    // A course that turns the person away is not one they visited, so it stays out of their Recently accessed.
    // A second screen shows a course its main window has already visited.
    if (analyticsEnabled && !turnsAway(course) && secondScreen.reportsPresence()) {
      updateCourseList(course).catch((error: unknown) => log.error("Could not record course visit:", error));
      void this.profile.logCourseVisit(course);
    }
    if (tutorsId.value?.login && tutorsId.value.share === "true" && secondScreen.reportsPresence()) {
      void presenceService.startCourseRoster(course.courseId);
    } else {
      presenceService.stopPresenceListener();
    }
    if (course.authLevel! > 0 && !tutorsId.value?.login) {
      localStorage.loginCourse = course.courseId;
      void goto(`/auth`);
    }
    if (course.hasEnrollment && tutorsId.value?.login) {
      rbacService.loadRole(tutorsId.value.login, course.courseId, course);
      rbacService.checkLecturerStatus(course);
    }
  },

  /**
   * Adds course to user's favorites
   * @param courseId - Course to favorite
   */
  async favouriteCourse(courseId: string) {
    await this.profile.favouriteCourse(courseId);
  },

  /**
   * Removes course from user's favorites
   * @param courseId - Course to unfavorite
   */
  async unfavouriteCourse(courseId: string) {
    await this.profile.unfavouriteCourse(courseId);
  },

  /**
   * Deletes a course visit record
   * @param courseId - Course visit to delete
   */
  async deleteCourseVisit(courseId: string) {
    await this.profile.deleteCourseVisit(courseId);
  },

  /**
   * Retrieves user's course visit history
   * @returns Promise resolving to array of course visits
   */
  getCourseVisits(): Promise<CourseVisit[]> {
    return this.profile.getCourseVisits();
  },

  lastPageView: "",
  lastLearningEvent: "",
  /** The first page of a session is arrived at, so there is a navigation to report from the start. */
  pendingNavigation: true,

  /**
   * Nothing is reported while a navigation is in flight. The destination's load sets `currentLo` before
   * SvelteKit commits the new `page.params`, so a report taken mid-flight pairs the page being left with
   * the learning object being arrived at, and counts a page load nobody made. Starts true: the first page
   * of a session is still being arrived at until the layout's first `afterNavigate`.
   */
  navigationInFlight: true,
  navigationAttempt: 0,

  /**
   * A navigation has started. One that keeps the path - an anchor, the skip link, a search filter - is
   * not a move to another page, so it holds nothing. Returns the attempt, for {@link navigationAbandoned}.
   */
  navigating(from?: string, to?: string): number {
    if (from !== undefined && from === to) return this.navigationAttempt;
    this.navigationInFlight = true;
    return ++this.navigationAttempt;
  },

  /** A navigation was cancelled before it landed, so no `afterNavigate` will release the hold it set. */
  navigationAbandoned(attempt: number): void {
    if (attempt === this.navigationAttempt) this.navigationInFlight = false;
  },

  navigated(from?: string, to?: string): void {
    this.navigationInFlight = false;
    if (from !== undefined && from === to) return;
    this.pendingNavigation = true;
  },

  /**
   * Records a learning event and broadcasts if sharing enabled
   *
   * The course layout runs again as the student and their preferences load. Count a page
   * once per arrival, including genuine return visits. A change to sharing or sentiment
   * can update Tutors Live without recording another page load.
   *
   * @param params - Event parameters to record
   */
  learningEvent(params: Record<string, string>): void {
    if (anonMode || this.navigationInFlight) return;
    if (currentCourse.value && currentLo.value && tutorsId.value) {
      const page = JSON.stringify([currentCourse.value.courseId, params.loid ?? "", currentLo.value.route, tutorsId.value.login ?? ""]);
      const presence = JSON.stringify([page, tutorsId.value.sentiment, tutorsId.value.share]);
      const newPage = this.pendingNavigation || page !== this.lastPageView;
      const newPresence = this.pendingNavigation || presence !== this.lastLearningEvent;
      this.pendingNavigation = false;
      this.lastPageView = page;
      this.lastLearningEvent = presence;

      if (newPage && analyticsEnabled) {
        // A page a second screen followed to is not one the student opened, but time may still be recorded against it.
        if (secondScreen.countsVisit()) analyticsService.learningEvent(currentCourse.value, params, currentLo.value, tutorsId.value);
        else analyticsService.viewing(params, currentLo.value);
      }
      if (newPresence && secondScreen.reportsPresence() && tutorsId.value.share === "true" && !currentCourse.value.isPrivate) {
        presenceService.sendLoEvent(currentCourse.value, currentLo.value, tutorsId.value);
      }
    }
  },

  /**
   * Starts periodic analytics update timer
   * Updates page counts every 30 seconds when page is visible.
   * One timer per tab: a start while one is running keeps it, so repeated starts never stack heartbeats.
   * Of a main window and its second screen, both in view, only the main one records.
   */
  startTimer() {
    if (anonMode || this.intervalId !== null) return;
    this.intervalId = setInterval(() => {
      if (!document.hidden && secondScreen.countsTime() && currentCourse.value && currentLo.value && tutorsId.value) {
        if (analyticsEnabled) analyticsService.updatePageCount(currentCourse.value, currentLo.value, tutorsId.value);
      }
    }, 30 * 1000);
  },

  /**
   * Stops analytics update timer
   */
  stopTimer() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  },

  checkWhiteList(): void {
    const course = currentCourse.value;
    if (course && turnsAway(course)) void goto(`/`);
  }
};

/**
 * A course that needs a sign-in and has a whitelist turns away everyone not on the whitelist or among its
 * educators, including someone not yet signed in.
 */
function turnsAway(course: Course): boolean {
  if (!course.authLevel || course.authLevel < 1) return false;
  const whitelist = course.enrollment?.whitelist;
  if (!whitelist || whitelist.length === 0) return false;
  const login = tutorsId.value?.login;
  if (!login) return true;
  return !(course.enrollment?.educators?.includes(login) ?? false) && !whitelist.includes(login);
}
