/**
 * Authentication and user connection management service.
 * Handles user authentication, course access, analytics tracking, and presence management.
 * Supports both authenticated and anonymous modes.
 */

import { browser } from "$app/env";
import { goto } from "$app/navigation";
import type { Course } from "@tutors/tutors-model-lib";

import { analyticsService, presenceService } from "@tutors/community";
import { optInToLiveEvents, optOutOfLiveEvents, reportCourseOpened, reportLoViewed, startLiveEvents } from "./live-events.ts";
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
export let analyticsEnabled = true;

/** Stops the Tutors Live heartbeat. Module scope because the service is a literal. */
let stopLiveEvents: (() => void) | null = null;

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
      tutorsId.value = { ...user, share: "true", sentiment: "neutral" };
      tutorsId.value.sentiment! = (await getTutorsConnectUserSentiment(user.login)) ?? "neutral";
      tutorsId.value.share = (await getTutorsConnectUserOnlineStatus(user.login)) ?? "online";
      // Sharing is the same consent Tutors Live needs, and it is the only thing
      // that ever puts an identifier - a hash, never a login - on an event.
      if (tutorsId.value.share === "online") void optInToLiveEvents(user.login);
      addOrUpdateStudent(tutorsId.value).catch((err) => log.error("Failed to update student record:", err));
      if (browser) {
        if (!localStorage.share) {
          localStorage.share = true;
        }
        tutorsId.value.share = localStorage.share;
        if (localStorage.loginCourse) {
          const courseId = localStorage.loginCourse;
          localStorage.removeItem("loginCourse");
          goto(`/course/${courseId}`);
        }
        if (currentCourse.value && tutorsId.value.share === "true") {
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
        optOutOfLiveEvents();
      } else {
        localStorage.share = tutorsId.value.share = "true";
        if (tutorsId.value.login) void optInToLiveEvents(tutorsId.value.login);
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
    // Tutors Live is counted in anonymous mode too: the event carries a rotating
    // token and a course id, and nothing that could identify anyone.
    reportCourseOpened(course.courseId);
    // Locks gate what students can see, so they must load even in anonymous mode -
    // otherwise `locksLoaded` never becomes true and the course renders empty.
    if (course.hasEnrollment) {
      void rbacService.loadContentLocks(course.courseId);
    } else {
      rbacService.clear();
    }
    if (anonMode) return;
    // A course that turns the person away is not one they visited, so it stays out of their Recently accessed.
    if (analyticsEnabled && !turnsAway(course)) {
      updateCourseList(course);
      this.profile.logCourseVisit(course);
    }
    if (tutorsId.value?.login && tutorsId.value.share === "true") {
      void presenceService.startCourseRoster(course.courseId);
    } else {
      presenceService.stopPresenceListener();
    }
    if (course.authLevel! > 0 && !tutorsId.value?.login) {
      localStorage.loginCourse = course.courseId;
      goto(`/auth`);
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
   * Reports once per page the student arrives at. The course layout calls this from an `$effect`
   * tracking the course, the learning object and the id, so one navigation runs it several times as
   * those resolve: once with the previous learning object still in place, again when the new one
   * arrives, again when the id settles. Each repeat cost a page-load count the student had not made
   * and a broadcast to every other student in the course.
   *
   * Two things make an event worth reporting, and payload alone cannot tell them apart. A navigation
   * means the student went somewhere, including back to a page they had already read, which is a
   * second genuine page load. A change in the payload - a new learning object, or a mood Tutors Live
   * renders - means something worth telling others even with no navigation. A repeat of the same
   * payload with no navigation behind it is neither, and is the only case dropped here.
   *
   * @param params - Event parameters to record
   */
  learningEvent(params: Record<string, string>): void {
    if (this.navigationInFlight) return;
    if (currentCourse.value && currentLo.value) {
      reportLoViewed(currentCourse.value.courseId, currentLo.value.route, currentLo.value.type);
    }
    if (anonMode) return;
    if (currentCourse.value && currentLo.value && tutorsId.value) {
      const identity = [params.loid ?? "", currentLo.value.route, tutorsId.value.login ?? "", tutorsId.value.sentiment ?? "", tutorsId.value.share ?? ""].join("|");
      if (!this.pendingNavigation && identity === this.lastLearningEvent) return;
      this.pendingNavigation = false;
      this.lastLearningEvent = identity;

      if (analyticsEnabled) analyticsService.learningEvent(currentCourse.value, params, currentLo.value, tutorsId.value);
      if (tutorsId.value.share === "true" && !currentCourse.value.isPrivate) {
        presenceService.sendLoEvent(currentCourse.value, currentLo.value, tutorsId.value);
      }
    }
  },

  /**
   * Starts periodic analytics update timer
   * Updates page counts every 30 seconds when page is visible.
   * One timer per tab: a start while one is running keeps it, so repeated starts never stack heartbeats.
   */
  startTimer() {
    stopLiveEvents ??= startLiveEvents(
      () => currentCourse.value?.courseId,
      () => currentLo.value?.route
    );
    if (anonMode || this.intervalId !== null) return;
    this.intervalId = setInterval(() => {
      if (!document.hidden && currentCourse.value && currentLo.value && tutorsId.value) {
        if (analyticsEnabled) analyticsService.updatePageCount(currentCourse.value, currentLo.value, tutorsId.value);
      }
    }, 30 * 1000);
  },

  /**
   * Stops analytics update timer
   */
  stopTimer() {
    stopLiveEvents?.();
    stopLiveEvents = null;
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  },

  checkWhiteList(): void {
    const course = currentCourse.value;
    if (course && turnsAway(course)) goto(`/`);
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
