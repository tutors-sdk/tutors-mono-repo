import log from "@tutors/logger";
import { rune } from "@tutors/runes";
import { contentLocks, isEducator, locksLoaded, tutorsId, currentCourse } from "@tutors/runes";
import type { Lo } from "@tutors/tutors-model-lib";
import type { Role, Permission } from "./types.ts";
import { roleHasPermission } from "./permissions.ts";
import { getLocksForCourse, upsertLock } from "./lock-store.ts";

/**
 * The lecturer's per-course "show locked content to students" setting. It is stored as a reserved row in the
 * locks table, so every visitor's browser already reads it with the course's locks and lecturers can already
 * write it. It is not a route: route matching below never treats it as a lock.
 */
export const SHOW_LOCKED_KEY = "@settings/show-locked";

/** The longest wait before looking at the clock again: a timer set for next week does not count the hours a laptop sleeps. */
const RELEASE_CHECK_MS = 60_000;

/** A lock and, when it is scheduled, the UTC instant it opens by itself. */
type LockState = { locked: boolean | undefined; releaseAt?: string };

/**
 * What a lock change from Educator Control came to (Rules 0657-0658): saved by the server; kept in this
 * browser only, because the server has no lock database; or not saved, so the previous setting is back.
 */
export type LockChangeResult = "saved" | "local" | "unsaved";

/** Drops trailing slashes. A loop, not /\/+$/, which backtracks polynomially on long runs of "/" (CodeQL js/polynomial-redos). */
function normalizeRoute(route: string): string {
  let end = route.length;
  while (end > 0 && route[end - 1] === "/") end--;
  return route.slice(0, end);
}

function isRouteLocked(route: string, locks: Map<string, boolean>): boolean {
  if (!route) return false;
  const normalized = normalizeRoute(route);
  return locks.get(route) === true || locks.get(normalized) === true;
}

/** Path after the LO-type segment, e.g. `/lab/cs101/week-01` → `cs101/week-01`. */
function routePathAfterType(route: string): string {
  const parts = normalizeRoute(route).split("/").filter(Boolean);
  return parts.slice(1).join("/");
}

/** Returns true if loRoute matches any locked route (exact or descendant). */
export function isLoRouteLocked(
  loRoute: string,
  locks: Map<string, boolean>,
): boolean {
  if (!loRoute) return false;

  const normalized = normalizeRoute(loRoute);
  if (isRouteLocked(normalized, locks)) return true;

  const loPath = routePathAfterType(normalized);
  if (!loPath) return false;

  for (const [route, locked] of locks) {
    if (!locked) continue;
    const lockPath = routePathAfterType(route);
    // Require course id + at least one segment so `/topic/{courseId}` cannot lock the whole course.
    if (!lockPath || lockPath.split("/").length < 2) continue;
    if (loPath === lockPath || loPath.startsWith(`${lockPath}/`)) {
      return true;
    }
  }
  return false;
}

function createRbacService() {
  const currentRole = rune<Role>("student");
  const currentUserId = rune("");
  const currentCourseId = rune("");
  // Routes with a lock change waiting for the server; Educator Control disables their switches (Rule 0658).
  const pendingLocks = rune<Set<string>>(new Set());
  // Set once the server answers that it has no lock database, so Educator Control says changes stay in this browser.
  const savedLocally = rune(false);
  // When each scheduled lock opens, as UTC instants. contentLocks holds what is locked now, so once a release
  // time passes the lock leaves both maps and every card, tree and search result follows (Rule 0962).
  const releaseTimes = rune<Map<string, string>>(new Map());
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let loadedLocksCourseId = "";

  function loadRole(userId: string, courseId: string, course?: { enrollment?: { educators?: string[] } }): void {
    if (!userId || !courseId) {
      currentRole.value = "student";
      currentUserId.value = "";
      currentCourseId.value = "";
      return;
    }

    currentUserId.value = userId;
    currentCourseId.value = courseId;

    const educators = course?.enrollment?.educators ?? currentCourse.value?.enrollment?.educators ?? [];
    currentRole.value = educators.includes(userId) ? "educator" : "student";
  }

  function resolvedCourseId(): string {
    return currentCourseId.value || currentCourse.value?.courseId || "";
  }

  function hasPermission(permission: Permission): boolean {
    return roleHasPermission(currentRole.value, permission);
  }

  async function loadContentLocks(courseId: string): Promise<void> {
    if (!courseId) {
      locksLoaded.value = true;
      loadedLocksCourseId = "";
      return;
    }
    // Only clear the loaded flag when switching courses — avoids TOC remount loops
    // for enrolled students while locks are refreshed for the same course.
    if (loadedLocksCourseId !== courseId) {
      locksLoaded.value = false;
      // Whether the server keeps lock changes is learned again for each course.
      savedLocally.value = false;
    }

    try {
      const locks = await getLocksForCourse(courseId);
      if (locks.length > 0) {
        showLocks(
          new Map(locks.map((lock) => [lock.lo_route, lock.locked])),
          new Map(locks.flatMap((lock) => (lock.locked && lock.release_at ? [[lock.lo_route, lock.release_at] as const] : [])))
        );
      } else {
        showLocks(stored<boolean>(locksKey(courseId)), stored<string>(releasesKey(courseId)));
      }
    } catch (error) {
      // Never reject: callers fire this without awaiting, and an unhandled
      // rejection here would surface as a console error on every course visit.
      log.error("loadContentLocks failed:", error);
      showLocks(new Map(), new Map());
    } finally {
      locksLoaded.value = true;
      loadedLocksCourseId = courseId;
    }
  }

  /**
   * Shows a course's locks, leaving out any whose release time has passed, and looks again when the next one is
   * due. A release time that is not a date is dropped and its lock stays, so a bad value never opens anything.
   */
  function showLocks(locks: Map<string, boolean>, releases: Map<string, string>) {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    const now = Date.now();
    let next = Infinity;
    const waiting = new Map<string, string>();
    for (const [route, releaseAt] of releases) {
      const due = Date.parse(releaseAt);
      if (due <= now) locks.set(route, false);
      else if (due > now) {
        waiting.set(route, new Date(due).toISOString());
        next = Math.min(next, due);
      }
    }
    contentLocks.value = locks;
    releaseTimes.value = waiting;
    if (typeof window !== "undefined" && waiting.size > 0) waitForRelease(next);
  }

  function waitForRelease(next: number) {
    releaseTimer = setTimeout(
      () => {
        if (Date.now() < next) waitForRelease(next);
        else showLocks(new Map(contentLocks.value), releaseTimes.value);
      },
      Math.min(next - Date.now(), RELEASE_CHECK_MS)
    );
  }

  /** Locks or unlocks one resource by hand, which removes any scheduled release it had. */
  function toggleContentLock(loRoute: string, locked: boolean): Promise<LockChangeResult> {
    return changeLock(loRoute, { locked });
  }

  /** Locks one resource until `releaseAt`, a UTC instant, when it opens for students by itself (Rule 0960). */
  function scheduleRelease(loRoute: string, releaseAt: string): Promise<LockChangeResult> {
    return changeLock(loRoute, { locked: true, releaseAt });
  }

  /** The UTC instant a locked resource opens by itself, if it has one still to come. */
  function releaseTime(loRoute: string): string | undefined {
    return releaseTimes.value.get(loRoute);
  }

  /** Every release still to come in the course on screen, as UTC instants. */
  function scheduledReleases(): string[] {
    return [...releaseTimes.value.values()];
  }

  async function changeLock(loRoute: string, change: LockState & { locked: boolean }): Promise<LockChangeResult> {
    const courseId = resolvedCourseId();
    const pendingKey = `${courseId}|${loRoute}`;
    // One change per lock at a time, so a late answer can never undo a newer change.
    if (!courseId || pendingLocks.value.has(pendingKey)) return "unsaved";

    // The course whose locks are on screen: an answer that arrives after the educator has moved to another
    // course must not touch that course's locks or the local-only notice.
    const shownCourseId = loadedLocksCourseId;
    const stillShown = () => loadedLocksCourseId === shownCourseId;
    const previous: LockState = { locked: contentLocks.value.get(loRoute), releaseAt: releaseTime(loRoute) };
    setPending(pendingKey, true);
    applyLock(courseId, loRoute, change);
    try {
      const result = await upsertLock(courseId, loRoute, change.locked, change.releaseAt);
      if (result === "saved") {
        if (stillShown()) savedLocally.value = false;
        return "saved";
      }
      if (result === "unavailable") {
        if (stillShown()) savedLocally.value = true;
        return "local";
      }
      // Refused or unreachable: put the switch back so the panel shows what students see.
      applyLock(courseId, loRoute, previous, stillShown());
      return "unsaved";
    } finally {
      setPending(pendingKey, false);
    }
  }

  function setPending(pendingKey: string, pending: boolean) {
    const updated = new Set(pendingLocks.value);
    if (pending) updated.add(pendingKey);
    else updated.delete(pendingKey);
    pendingLocks.value = updated;
  }

  function isLockPending(loRoute: string): boolean {
    return pendingLocks.value.has(`${resolvedCourseId()}|${loRoute}`);
  }

  /** Sets one lock in the course's localStorage copy and, when that course is on screen, in what is shown too. */
  function applyLock(courseId: string, loRoute: string, { locked, releaseAt }: LockState, onScreen = true) {
    const locks = new Map(onScreen ? contentLocks.value : stored<boolean>(locksKey(courseId)));
    const releases = new Map(onScreen ? releaseTimes.value : stored<string>(releasesKey(courseId)));
    if (locked === undefined) locks.delete(loRoute);
    else locks.set(loRoute, locked);
    if (releaseAt === undefined) releases.delete(loRoute);
    else releases.set(loRoute, releaseAt);

    if (typeof window !== "undefined") {
      localStorage.setItem(locksKey(courseId), JSON.stringify(Object.fromEntries(locks)));
      localStorage.setItem(releasesKey(courseId), JSON.stringify(Object.fromEntries(releases)));
    }
    if (onScreen) showLocks(locks, releases);
  }

  const locksKey = (courseId: string) => `tutors-locks-${courseId}`;
  const releasesKey = (courseId: string) => `tutors-lock-releases-${courseId}`;

  /** One of the browser's own copies, or nothing when there is none or it cannot be read. */
  function stored<Value>(key: string): Map<string, Value> {
    if (typeof window === "undefined") return new Map();
    try {
      return new Map(Object.entries(JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, Value>));
    } catch {
      return new Map();
    }
  }

  function isLocked(loRoute: string): boolean {
    return contentLocks.value.get(loRoute) === true;
  }

  function isLoLocked(lo: Lo): boolean {
    // Course home remains reachable even if a stale lock exists on the course route.
    if (lo.type === "course") return false;

    const locks = contentLocks.value;
    if (lo.route && isLoRouteLocked(lo.route, locks)) return true;
    if (lo.video && lo.video !== lo.route && isLoRouteLocked(lo.video, locks)) return true;
    return false;
  }

  function isLoVisibleToStudent(lo: Lo): boolean {
    if (lo.hide) return false;
    if (isEducator.value || !currentCourse.value?.hasEnrollment) return true;
    if (!locksLoaded.value) return false;
    return !isLoLocked(lo);
  }

  function hasActiveLocks(): boolean {
    for (const [route, locked] of contentLocks.value) {
      if (locked && route !== SHOW_LOCKED_KEY) return true;
    }
    return false;
  }

  /** Whether the lecturer chose to show locked content to students (greyed out) rather than hide it. */
  function showLockedToStudents(): boolean {
    return contentLocks.value.get(SHOW_LOCKED_KEY) === true;
  }

  function setShowLockedToStudents(show: boolean): Promise<LockChangeResult> {
    return toggleContentLock(SHOW_LOCKED_KEY, show);
  }

  /**
   * Whether a resource gets a card for this viewer. Hidden resources never do. A locked one does for a
   * lecturer (greyed, with Unlock), and for a student only when the lecturer shows locked content (greyed,
   * no link); otherwise it is left out, as it is from the course tree and the LLM export.
   */
  function isLoCardVisible(lo: Lo): boolean {
    if (lo.hide) return false;
    return isEducator.value || !isLoLocked(lo) || showLockedToStudents();
  }

  function checkLecturerStatus(course?: { enrollment?: { educators?: string[] } }): void {
    const login = tutorsId.value?.login;
    const educators = course?.enrollment?.educators ?? currentCourse.value?.enrollment?.educators ?? [];
    if (!login || educators.length === 0) {
      isEducator.value = false;
      return;
    }
    isEducator.value = educators.includes(login);
  }

  function clear(): void {
    currentRole.value = "student";
    currentUserId.value = "";
    currentCourseId.value = "";
    showLocks(new Map(), new Map());
    pendingLocks.value = new Set();
    savedLocally.value = false;
    isEducator.value = false;
    // Lock state is known - there are none - so consumers must not treat this as pending.
    locksLoaded.value = true;
    loadedLocksCourseId = "";
  }

  return {
    currentRole,

    get role(): Role {
      return currentRole.value;
    },

    get isEducator(): boolean {
      return currentRole.value === "educator";
    },

    /** Whether lock changes are kept only in this browser because the server has no lock database. */
    get locksSavedLocally(): boolean {
      return savedLocally.value;
    },

    loadRole,
    hasPermission,
    loadContentLocks,
    toggleContentLock,
    scheduleRelease,
    releaseTime,
    scheduledReleases,
    isLockPending,
    isLocked,
    isLoLocked,
    isLoVisibleToStudent,
    hasActiveLocks,
    showLockedToStudents,
    setShowLockedToStudents,
    isLoCardVisible,
    checkLecturerStatus,
    clear
  };
}

export const rbacService = createRbacService();
