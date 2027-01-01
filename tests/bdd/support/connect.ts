import "./svelte-runes-shim.ts";
import { vi } from "vitest";
import { decorateCourseTree, type Course, type Enrollment, type Lo, type TutorsId } from "../../../src/course/model/src/tutors.ts";
import type { LoRecord } from "../../../src/services/community/src/types.svelte.ts";
import { liveService } from "../../../src/services/community/src/services/live.svelte.ts";
import { presenceService } from "../../../src/services/community/src/services/presence.svelte.ts";
import { realtime } from "../../../src/services/community/src/services/realtime.ts";
import { tutorsConnectService } from "../../../src/services/identity/connect/src/services/connect.svelte.ts";
import { localStorageProfile } from "../../../src/services/identity/connect/src/services/localStorageProfile.ts";
import { supabaseProfile } from "../../../src/services/identity/connect/src/services/supabaseProfile.svelte.ts";
import { recordingFunctions } from "../../../src/apps/reader/src/lib/server/api/store.ts";
import { analyticsLimit, courseVisitLimit, liveActivityLimit, whiteboardSaveLimit } from "../../../src/apps/reader/src/lib/server/api/rate-limit.ts";
import { currentCourse, currentLo, tutorsId } from "../../../src/platform/runes/src/index.svelte.ts";
import { materialiseCourse } from "../../support/arbitraries/course-tree.ts";
import { labShape, shape } from "./course.ts";
import { installReaderFetch, readerLocals, resetReaderApi, serveCourseJson, setReaderSession } from "./reader-api.ts";
import { browserStorage, recorder, settle } from "./supabase-recorder.ts";
import { POST as postLiveActivity } from "../../../src/apps/reader/src/routes/api/live/activity/+server.ts";
import { shown } from "../../../tools/scripts/lib/shown.ts";

/**
 * Drives the reader's connect, analytics, presence and live services the way
 * the reader's layouts do. A steps file that imports this must first mock
 * `@supabase/supabase-js` (returning `recorder`), `$app/env/public`,
 * `$app/env`, `$app/navigation` and an injected `IdentityClient`; every
 * module between those seams is the real product code.
 */

export const ALL_COURSES_CHANNEL = "tutors-all-course-access";

/** What the reader's server received on POST /api/live/activity, and how it answered. */
export type LiveActivityPost = { body: unknown; status: number; answer: unknown };
export const readerServer = { posts: [] as LiveActivityPost[] };

/**
 * The browser's `fetch`, wired to the reader's server: POST /api/live/activity runs the real route
 * handler, the way SvelteKit would. Anything else is a 404, so a scenario never reaches the network.
 */
async function readerFetch(input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> {
  const url = shown(input);
  if (url !== "/api/live/activity" || init?.method !== "POST") return new Response(null, { status: 404 });
  const request = new Request(`https://reader.invalid${url}`, { method: "POST", headers: init.headers, body: init.body });
  // The reader's own pages post with the student's session cookie.
  const response = await postLiveActivity({ request, locals: readerLocals() } as Parameters<typeof postLiveActivity>[0]);
  const text = await response.clone().text();
  readerServer.posts.push({ body: JSON.parse(shown(init.body)), status: response.status, answer: text ? JSON.parse(text) : null });
  return response;
}

/**
 * Sends a body to the reader's server as any client could, not only the reader's own pages: with the
 * session cookie of `as`, or with none.
 */
export async function postToReaderServer(body: string, as: TutorsId | null): Promise<{ status: number; answer: unknown; retryAfter: string | null }> {
  const response = await postLiveActivity({
    request: new Request("https://reader.invalid/api/live/activity", { method: "POST", headers: { "content-type": "application/json" }, body }),
    locals: readerLocals(as)
  } as Parameters<typeof postLiveActivity>[0]);
  const text = await response.text();
  return { status: response.status, answer: text ? JSON.parse(text) : null, retryAfter: response.headers.get("retry-after") };
}

/** A Tutors Live tab, in another browser, reported itself as a watcher of `topic` `secondsAgo` before now. */
export function liveWatcher(topic: string, watcher: string, secondsAgo = 0): void {
  recorder.rows("realtime_watchers").push({ topic, watcher, seen_at: new Date(Date.now() - secondsAgo * 1000).toISOString() });
}

/** A browser tab with nobody signed in, no course open and nobody online. */
export function freshBrowser(): void {
  vi.clearAllMocks();
  liveService.stopGlobalPresenceService();
  presenceService.stopPresenceListener();
  void realtime.reset();
  recorder.reset();
  resetReaderApi();
  recordingFunctions.missing = false;
  for (const limit of [liveActivityLimit, analyticsLimit, whiteboardSaveLimit, courseVisitLimit]) limit.reset();
  const storage = browserStorage();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage });
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("fetch", readerFetch);
  installReaderFetch();
  readerServer.posts = [];

  tutorsId.value = null;
  currentCourse.value = null;
  currentLo.value = null;
  tutorsConnectService.profile = localStorageProfile;
  tutorsConnectService.identityClient = { signIn: vi.fn(), signOut: vi.fn() };
  Object.assign(tutorsConnectService, { lastPageView: "", lastLearningEvent: "", pendingNavigation: true, navigationInFlight: true, navigationAttempt: 0 });
  localStorageProfile.courseVisits = [];
  supabaseProfile.courseVisits = [];

  Object.assign(presenceService, { courseSubscription: null, listeningTo: "" });
  presenceService.studentsOnline.value = [];
  presenceService.studentEventMap.clear();

  Object.assign(liveService, { courseSubscription: null, listeningAll: false });
  liveService.listeningForCourse.value = "";
  liveService.coursesOnline.value = [];
  liveService.studentsOnline.value = [];
  liveService.studentEventMap.clear();
  liveService.courseEventMap.clear();
}

/** The identity the identity adapter hands the reader for a GitHub user. */
export function githubUser(name: string): TutorsId {
  const login = name.toLowerCase();
  return { name, login, email: `${login}@example.com`, image: `https://avatars.example/${login}.png`, share: "true", sentiment: "neutral" };
}

/**
 * A published course with one topic of `labCount` labs, loaded as the reader loads it.
 * `properties` are the course's properties.yaml; `enrollment` is its enrollment.yaml, as the generator emits it.
 */
export function publishedCourse(courseId: string, labCount = 2, properties: Record<string, unknown> = {}, enrollment?: Enrollment): Course {
  const labs = Array.from({ length: labCount }, (_, l) => labShape(`Lab ${l + 1}`, [{ title: "Setup", contentMd: "# Setup" }]));
  const title = `Course ${courseId}`;
  const raw = materialiseCourse({ title, summary: `${title} summary`, contentMd: `# ${title}`, children: [shape("topic", "Topic 1", labs)] });
  Object.assign(raw.properties, properties);
  const course = structuredClone(raw) as unknown as Course;
  if (enrollment) course.enrollment = enrollment;
  serveCourseJson(courseId, enrollment ? { ...raw, enrollment } : raw);
  decorateCourseTree(course, courseId, `${courseId}.netlify.app`);
  return course;
}

export function labsOf(course: Course): Lo[] {
  return [...new Set(course.loIndex.values())].filter((lo) => lo.type === "lab");
}

/** What the reader's root layout does once the identity adapter reports a session. */
export async function signIn(user: TutorsId): Promise<void> {
  setReaderSession(user);
  await tutorsConnectService.reconnect(user);
  await settle();
}

/** What the course layout does when a page of `course` showing `lo` is opened. */
export async function openLo(course: Course, lo: Lo): Promise<void> {
  const arriving = currentCourse.value?.courseId !== course.courseId;
  currentCourse.value = course;
  currentLo.value = lo;
  if (arriving) {
    tutorsConnectService.checkWhiteList();
    tutorsConnectService.courseVisit(course);
  }
  // Opening a page is a navigation, which is what the layout reports on; calling `learningEvent`
  // again without this is the layout's effect re-running, not the student going anywhere.
  tutorsConnectService.navigated();
  tutorsConnectService.learningEvent({});
  await settle();
}

/** A different student, in their own browser, signs in and opens a lab of `course`. */
export async function studentOpensLab(name: string, course: Course, lab = 0): Promise<void> {
  tutorsId.value = null;
  setReaderSession(null);
  currentCourse.value = null;
  await signIn(githubUser(name));
  await openLo(course, labsOf(course)[lab]);
}

/**
 * A lo-event arriving over realtime from another student's browser, in the wire
 * format `presenceService.sendLoEvent` broadcasts. Only the listeners under test
 * are product code here; the sender is the network.
 */
export function loEventArrives(channel: string, name: string, course: Course, lo: Lo): void {
  const user = githubUser(name);
  recorder.relay(channel, {
    type: "broadcast",
    event: "lo-event",
    payload: {
      courseId: course.courseId,
      courseUrl: course.courseUrl,
      courseTitle: course.title,
      img: lo.img,
      title: lo.title,
      loRoute: lo.route,
      type: lo.type,
      isPrivate: false,
      user: { fullName: user.name, avatar: user.image, id: user.login, sentiment: user.sentiment }
    }
  });
}

/**
 * Another student's latest activity as the database holds it: the row `sendLoEvent` upserts into
 * `tutors-connect-latest` from their browser, stamped `minutesAgo` before the reader's clock.
 */
export function storedActivity(name: string, course: Course, lo: Lo, minutesAgo: number): void {
  const user = githubUser(name);
  const row = {
    course_id: course.courseId,
    student_id: user.login,
    payload: {
      courseId: course.courseId,
      courseUrl: course.courseUrl,
      courseTitle: course.title,
      img: lo.img,
      title: lo.title,
      loRoute: lo.route,
      type: lo.type,
      isPrivate: false,
      user: { fullName: user.name, avatar: user.image, id: user.login, sentiment: user.sentiment }
    },
    received_at: new Date(Date.now() - minutesAgo * 60_000).toISOString()
  };
  const rows = recorder.rows("tutors-connect-latest");
  const at = rows.findIndex((existing) => existing.course_id === row.course_id && existing.student_id === row.student_id);
  if (at >= 0) rows[at] = row;
  else rows.push(row);
}

/** The learning events the reader stored for Tutors Live for `name`, in order: its upserts into tutors-connect-latest. */
export function liveActivityStored(name: string): LoRecord[] {
  return recorder
    .upserts("tutors-connect-latest")
    .map((row) => row.payload as LoRecord)
    .filter((payload) => payload.user?.fullName === name);
}

/** How many times the reader asked the database for a course's online list. */
export function onlineListLoads(): number {
  return recorder.tableCalls.filter((call) => call.table === "tutors-connect-latest" && call.op === "select").length;
}
