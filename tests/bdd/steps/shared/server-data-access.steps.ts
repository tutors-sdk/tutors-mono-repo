import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

vi.mock("../../../../src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => {
  const { publicEnv } = await import("../../support/supabase-recorder.ts");
  const { READER_ORIGIN } = await import("../../support/reader-api.ts");
  return Object.assign(publicEnv, { PUBLIC_READER_URL: READER_ORIGIN });
});
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);
vi.mock("$app/env", () => ({ browser: true, building: false, goto: vi.fn() }));
// The Time layout reads the reporting period, which reaches i18n and so the runes behind it.
vi.mock("../../../../src/platform/runes/src/index.svelte.ts", () => import("../../support/runes-stub.ts"));

import type { Course, Lo } from "../../../../src/course/model/src/tutors.ts";
import { catalogueService } from "../../../../src/services/community/src/services/catalogue.ts";
import { load as loadTimeCourse } from "../../../../src/apps/time/src/routes/[courseid]/(calendar-lab)/+layout.ts";
import { freshBrowser, githubUser, labsOf, openLo, publishedCourse, signIn } from "../../support/connect.ts";
import { anonPolicies, anyAnonPolicy, builtSchema, type Schema } from "../../support/migrations.ts";
import { answerCourseWith, apiRequests, outsideRequests, readerRequest, serveCourseJson, setReaderSession, takeCourseHostDown } from "../../support/reader-api.ts";
import { recorder } from "../../support/supabase-recorder.ts";
import { tutorsId } from "../../../../src/platform/runes/src/index.svelte.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/shared/server-data-access.feature");

const ANON_KEY = "anon-key";
const STUDENT_TABLES = ["learning_records", "calendar", "tutors-connect-users", "tutors-connect-latest", "tutors-connect-profiles", "whiteboard_scenes"];
const capitalised = (login: string) => login[0].toUpperCase() + login.slice(1);

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function personalRoom(course: Course, lo: Lo, login: string): string {
  return `wb-personal:${encodeURIComponent(course.courseId)}:${encodeURIComponent(lo.route)}:${encodeURIComponent(login)}`;
}

function sharedRoom(courseId: string, route: string): string {
  return `wb-shared:${encodeURIComponent(courseId)}:${encodeURIComponent(route)}`;
}

type TimeData = { role: string; calendar: Record<string, unknown>[]; learningRecords: Record<string, unknown>[]; users: Record<string, unknown>[] };

describeFeature(feature, ({ Background, Rule }) => {
  let course: Course;
  let response: Response;
  let body: unknown;
  let schema: Schema;
  let anonCallsBefore = 0;
  let timeCourse: { calendarModel: { week: { rows: { full_name: string }[] } } } | null;

  const firstLab = () => labsOf(course)[0];
  const expectCourse = (courseId: string) => expect(course.courseId).toBe(courseId);

  async function answer(r: Response) {
    response = r;
    body = r.headers.get("content-type")?.includes("application/json") ? await r.json() : await r.text();
  }

  const nobodySignedIn = () => {
    setReaderSession(null);
    tutorsId.value = null;
  };
  const signedIn = (_ctx: unknown, name: string) => signIn(githubUser(name));
  const readerAnswers = (_ctx: unknown, status: number) => expect(response.status).toBe(status);
  const nothingTouched = () => {
    expect(recorder.tableCalls).toEqual([]);
    expect(recorder.rpcCalls).toEqual([]);
  };

  const postPageLoad = async (_ctx: unknown, courseId: string, named: string) => {
    expectCourse(courseId);
    await answer(await readerRequest("POST", "/api/analytics", { kind: "page-load", courseId, loId: firstLab().route, loType: "lab", day: today(), studentId: named }));
  };

  function seedStudents(courseId: string, logins: string[]) {
    expectCourse(courseId);
    for (const login of logins) {
      recorder.seed("learning_records", [
        { course_id: courseId, student_id: login, lo_id: firstLab().route, duration: 4, count: 2, date_last_accessed: "2026-09-21T10:00:00Z", type: "lab" }
      ]);
      recorder.seed("calendar", [{ id: "2026-09-21", studentid: login, courseid: courseId, timeactive: 10, pageloads: 3 }]);
      recorder.seed("tutors-connect-users", [
        { github_id: login, full_name: capitalised(login), avatar_url: `https://avatars.example/${login}.png`, email: `${login}@example.com`, sentiment: "fine", online_status: "online" }
      ]);
    }
  }
  const seedThree = (_ctx: unknown, a: string, b: string, c: string, courseId: string) => seedStudents(courseId, [a, b, c]);
  const askTimeData = async (_ctx: unknown, courseId: string) => {
    expectCourse(courseId);
    await answer(await readerRequest("GET", `/api/time/${courseId}`));
  };
  const timeData = () => body as TimeData;
  const idsIn = (data: TimeData) => new Set([...data.calendar.map((r) => r.studentid), ...data.learningRecords.map((r) => r.student_id)]);

  const saveDrawing = async (who: string | null, courseId: string) => {
    expectCourse(courseId);
    await answer(await readerRequest("PUT", "/api/whiteboard", { courseId, route: firstLab().route, shared: false, elements: [{ id: `${who ?? "anonymous"}-rect`, type: "rectangle" }] }));
  };

  /** The whiteboard route's body limit in bytes (MAX_WHITEBOARD_SAVE_BYTES in routes/api/whiteboard/+server.ts). */
  const WHITEBOARD_LIMIT_BYTES = 4 * 1024 * 1024;
  const utf8Bytes = (text: string) => new TextEncoder().encode(text).byteLength;
  /** A whiteboard save body of exactly `bytes` UTF-8 bytes, its text drawn in `char`, topped up with ASCII. */
  function whiteboardBodyOf(who: string, bytes: number, char: string): string {
    const envelope = (text: string) => JSON.stringify({ courseId: course.courseId, route: firstLab().route, shared: false, elements: [{ id: `${who}-text`, type: "text", text }] });
    const room = bytes - utf8Bytes(envelope(""));
    const width = utf8Bytes(char);
    const sent = envelope(char.repeat(Math.floor(room / width)) + "a".repeat(room % width));
    expect(utf8Bytes(sent)).toBe(bytes);
    return sent;
  }
  const putWhiteboard = async (sent: string, headers: Record<string, string> = {}) => {
    await answer(await globalThis.fetch("/api/whiteboard", { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: sent }));
  };

  const askToLock = async (_ctx: unknown, courseId: string) => {
    expectCourse(courseId);
    await answer(await readerRequest("PUT", "/api/locks", { courseId, loRoute: firstLab().route, locked: true }));
  };
  const noLocks = (_ctx: unknown, courseId: string) => {
    expect(recorder.rows("tutors_content_locks").filter((r) => r.course_id === courseId)).toEqual([]);
  };
  const lockedBy = (_ctx: unknown, courseId: string, login: string) => {
    expect(recorder.rows("tutors_content_locks")).toMatchObject([{ course_id: courseId, lo_route: firstLab().route, locked: true, locked_by: login }]);
  };
  const publishWithEducator = (_ctx: unknown, courseId: string, educator: string) => {
    course = publishedCourse(courseId, 1, {}, { educators: [educator], whitelist: [], students: [] });
  };
  /** The reader consults the course's educators `minutes` ago (Eve opens its time data then), and the clock returns to now. */
  const readEducatorsAgo = async (_ctx: unknown, courseId: string, minutes: number) => {
    expectCourse(courseId);
    const now = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now - minutes * 60_000);
    setReaderSession(githubUser("Eve"));
    await readerRequest("GET", `/api/time/${courseId}`);
    setReaderSession(null);
    vi.setSystemTime(now);
  };
  const hostDown = (_ctx: unknown, courseId: string) => takeCourseHostDown(courseId);

  Background(({ Given }) => {
    Given("the course {string} is published with {number} labs and {string} as its educator", (_ctx, courseId: string, labs: number, educator: string) => {
      freshBrowser();
      course = publishedCourse(courseId, labs, {}, { educators: [educator], whitelist: [], students: [] });
    });
  });

  Rule(
    "If a request to record, read or change a student's data reaches the reader without a signed-in session, then the reader shall answer 401 and read or write no row.",
    ({ RuleScenario }) => {
      RuleScenario("An anonymous page load is refused", ({ Given, When, Then, And }) => {
        Given("nobody is signed in to the reader", nobodySignedIn);
        When("the browser posts a page load of the first lab of {string} naming the student {string}", postPageLoad);
        Then("the reader answers {number}", readerAnswers);
        And("no row is read from or written to the database", nothingTouched);
      });

      RuleScenario("An anonymous request for a course's time data is refused", ({ Given, When, Then, And }) => {
        Given("{string}, {string} and {string} have learning records and calendar rows in {string}", seedThree);
        And("nobody is signed in to the reader", nobodySignedIn);
        When("the browser asks the reader for the time data of {string}", askTimeData);
        Then("the reader answers {number}", readerAnswers);
        And("no row is read from or written to the database", nothingTouched);
      });
    }
  );

  Rule(
    "The reader shall store a signed-in student's learning records, calendar, sentiment, online status and shared presence under the GitHub login of the session, whatever student id the request names.",
    ({ RuleScenario }) => {
      RuleScenario("A request naming another student is stored under the session's login", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("the browser posts a page load of the first lab of {string} naming the student {string}", async (ctx, courseId: string, named: string) => {
          await postPageLoad(ctx, courseId, named);
          expect(response.status).toBe(204);
        });
        And("the browser sets the sentiment {string} and the online status {string} naming the student {string}", async (_ctx, sentiment: string, onlineStatus: string, named: string) => {
          await answer(await readerRequest("PATCH", "/api/me", { sentiment, onlineStatus, githubId: named }));
          expect(response.status).toBe(204);
        });
        And("the browser shares presence on the first lab of {string} naming the student {string}", async (_ctx, courseId: string, named: string) => {
          expectCourse(courseId);
          const payload = { courseId, loRoute: firstLab().route, title: firstLab().title, type: "lab", user: { id: named, fullName: capitalised(named), avatar: `https://avatars.example/${named}.png`, sentiment: "neutral" } };
          await answer(await readerRequest("POST", "/api/presence", { courseId, payload }));
          expect(response.status).toBe(204);
        });
        Then("the learning record, calendar row and presence row are stored under {string}", (_ctx, login: string) => {
          expect(recorder.rows("learning_records").map((r) => r.student_id)).toEqual([login]);
          expect(recorder.rows("calendar").map((r) => r.studentid)).toEqual([login]);
          expect(recorder.rows("tutors-connect-latest")).toMatchObject([{ course_id: course.courseId, student_id: login, payload: { user: { id: login } } }]);
        });
        And("the user row of {string} has the sentiment {string} and the online status {string}", (_ctx, login: string, sentiment: string, onlineStatus: string) => {
          expect(recorder.rows("tutors-connect-users").find((r) => r.github_id === login)).toMatchObject({ sentiment, online_status: onlineStatus });
        });
        And("nothing is stored under {string}", (_ctx, login: string) => {
          for (const table of STUDENT_TABLES) expect(JSON.stringify(recorder.rows(table)), table).not.toContain(`"${login}"`);
        });
      });

      RuleScenario("A signed-in student's lab visit reaches the database only through the reader's server", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("{string} opens the first lab of {string}", async (_ctx, _name: string, courseId: string) => {
          expectCourse(courseId);
          await openLo(course, firstLab());
        });
        Then("the learning record and calendar row are stored under {string}", (_ctx, login: string) => {
          expect(recorder.rows("learning_records")).toMatchObject([{ course_id: course.courseId, student_id: login, lo_id: firstLab().route, type: "lab" }]);
          expect(recorder.rows("calendar")).toMatchObject([{ studentid: login, courseid: course.courseId }]);
        });
        And("no row was written with the browser's anon key", () => {
          const writes = recorder.callsWith(ANON_KEY).filter((c) => ("op" in c ? c.op !== "select" : true));
          expect(writes).toEqual([]);
        });
      });
    }
  );

  Rule(
    "If a signed-in user who is not an educator of a course asks the reader to lock or unlock its content, then the reader shall answer 403 and leave the course's locks unchanged.",
    ({ RuleScenario }) => {
      RuleScenario("A student cannot lock a course's content", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader to lock the first lab of {string}", askToLock);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has no content locks", (_ctx, courseId: string) => {
          expect(recorder.rows("tutors_content_locks").filter((r) => r.course_id === courseId)).toEqual([]);
        });
      });

      RuleScenario("The course's educator can lock its content", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader to lock the first lab of {string}", askToLock);
        Then("the reader answers {number}", readerAnswers);
        And("the first lab of {string} is locked by {string}", (_ctx, courseId: string, login: string) => {
          expect(recorder.rows("tutors_content_locks")).toMatchObject([{ course_id: courseId, lo_route: firstLab().route, locked: true, locked_by: login }]);
        });
      });
    }
  );

  Rule(
    "If the reader cannot read a course's educators from its host and holds no copy read within the last hour, then the reader shall answer 503 to a request that needs them and leave the course's locks unchanged.",
    ({ RuleScenario }) => {
      RuleScenario("The course host is down and the reader never read the course", ({ Given, When, Then, And }) => {
        Given("the course {string} is published with {string} as its educator", publishWithEducator);
        And("the host of {string} is unreachable", hostDown);
        And("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader to lock the first lab of {string}", askToLock);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has no content locks", noLocks);
      });

      RuleScenario("The course host is down and the reader's copy is older than an hour", ({ Given, When, Then, And }) => {
        Given("the course {string} is published with {string} as its educator", publishWithEducator);
        And("the reader read the educators of {string} {number} minutes ago", readEducatorsAgo);
        And("the host of {string} is unreachable", hostDown);
        And("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader to lock the first lab of {string}", askToLock);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has no content locks", noLocks);
      });
    }
  );

  Rule("While a course's host is unreachable, the reader shall decide who teaches the course from the copy of its educators it read within the last hour.", ({ RuleScenario }) => {
    RuleScenario("An educator locks content while the course host is briefly down", ({ Given, When, Then, And }) => {
      Given("the course {string} is published with {string} as its educator", publishWithEducator);
      And("the reader read the educators of {string} {number} minutes ago", readEducatorsAgo);
      And("the host of {string} is unreachable", hostDown);
      And("{string} is signed in to the reader", signedIn);
      When("the browser asks the reader to lock the first lab of {string}", askToLock);
      Then("the reader answers {number}", readerAnswers);
      And("the first lab of {string} is locked by {string}", lockedBy);
    });

    RuleScenario("With the course host up, a removed educator loses the lock at once", ({ Given, When, Then, And }) => {
      Given("the course {string} is published with {string} as its educator", publishWithEducator);
      And("the reader read the educators of {string} {number} minutes ago", readEducatorsAgo);
      And("{string} is republished without {string} as an educator", (_ctx, courseId: string) => {
        expectCourse(courseId);
        serveCourseJson(courseId, { title: course.title, properties: {}, enrollment: { educators: [], whitelist: [], students: [] } });
      });
      And("{string} is signed in to the reader", signedIn);
      When("the browser asks the reader to lock the first lab of {string}", askToLock);
      Then("the reader answers {number}", readerAnswers);
      And("{string} has no content locks", noLocks);
    });
  });

  Rule(
    "While a signed-in viewer is not an educator of a course, the reader shall return the course's time data with every other student's id replaced by a pseudonym and without any other student's name, avatar, sentiment or online status.",
    ({ RuleScenario }) => {
      RuleScenario("A student sees their own time and anonymous classmates", ({ Given, When, Then, And }) => {
        Given("{string}, {string} and {string} have learning records and calendar rows in {string}", seedThree);
        And("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader for the time data of {string}", askTimeData);
        Then("the reader answers {number}", readerAnswers);
        And("the time data holds the rows of {string} under {string}", (_ctx, _owner: string, login: string) => {
          expect(timeData().calendar.filter((r) => r.studentid === login)).toHaveLength(1);
          expect(timeData().learningRecords.filter((r) => r.student_id === login)).toHaveLength(1);
        });
        And("the time data holds the other students' rows under {number} pseudonyms that are not their logins", (_ctx, count: number) => {
          const others = [...idsIn(timeData())].filter((id) => id !== tutorsId.value?.login) as string[];
          expect(others).toHaveLength(count);
          for (const pseudonym of others) expect(["alice", "bob", "carol"]).not.toContain(pseudonym);
        });
        And("the time data names no student other than {string}", (_ctx, login: string) => {
          expect(timeData().users.map((u) => u.github_id)).toEqual([login]);
          const text = JSON.stringify(body);
          for (const other of ["alice", "bob"]) {
            expect(text).not.toContain(other);
            expect(text).not.toContain(capitalised(other));
          }
        });
      });

      RuleScenario("The course's educator sees every student by name", ({ Given, When, Then, And }) => {
        Given("{string}, {string} and {string} have learning records and calendar rows in {string}", seedThree);
        And("{string} is signed in to the reader", signedIn);
        When("the browser asks the reader for the time data of {string}", askTimeData);
        Then("the reader answers {number}", readerAnswers);
        And("the time data holds the rows of {string}, {string} and {string} with their names and avatars", (_ctx, a: string, b: string, c: string) => {
          // Older Time clients still expect an empty list during rollout.
          expect(timeData()).toMatchObject({ assignments: [] });
          expect(([...idsIn(timeData())] as string[]).sort(byCodeUnit)).toEqual([a, b, c]);
          for (const login of [a, b, c]) {
            expect(timeData().users.find((u) => u.github_id === login)).toMatchObject({ full_name: capitalised(login), avatar_url: `https://avatars.example/${login}.png` });
          }
        });
      });
    }
  );

  Rule("When a viewer who is not an educator of a course asks for its time data again, the reader shall give the other students pseudonyms that differ from the ones it gave before.", ({ RuleScenario }) => {
    RuleScenario("Pseudonyms do not link one answer to the next", ({ Given, When, Then, And }) => {
      const answers: TimeData[] = [];
      const others = (data: TimeData) => new Set([...idsIn(data)].filter((id) => id !== tutorsId.value?.login));
      Given("{string}, {string} and {string} have learning records and calendar rows in {string}", seedThree);
      And("{string} is signed in to the reader", signedIn);
      When("the browser asks the reader for the time data of {string} twice", async (_ctx, courseId: string) => {
        for (let i = 0; i < 2; i++) {
          await askTimeData(_ctx, courseId);
          expect(response.status).toBe(200);
          answers.push(timeData());
        }
      });
      Then("each answer gives every other student one pseudonym across its calendar and learning records", () => {
        for (const data of answers) {
          const inCalendar = new Set(data.calendar.map((r) => r.studentid).filter((id) => id !== tutorsId.value?.login));
          const inRecords = new Set(data.learningRecords.map((r) => r.student_id).filter((id) => id !== tutorsId.value?.login));
          expect(([...inCalendar] as string[]).sort(byCodeUnit)).toEqual(([...inRecords] as string[]).sort(byCodeUnit));
          expect(inCalendar.size).toBe(2);
        }
      });
      And("no pseudonym in the second answer appears in the first", () => {
        const first = others(answers[0]);
        for (const pseudonym of others(answers[1])) expect(first.has(pseudonym)).toBe(false);
      });
    });
  });

  Rule(
    "When a viewer opens a course in the time dashboard, the time dashboard shall load the course's time data from the reader's API with the viewer's reader session instead of from the database.",
    ({ RuleScenario }) => {
      RuleScenario("A lecturer opens a course in the time dashboard", ({ Given, When, Then, And }) => {
        Given("{string} and {string} have learning records and calendar rows in {string}", (_ctx, a: string, b: string, courseId: string) => seedStudents(courseId, [a, b]));
        And("{string} is signed in to the reader", signedIn);
        When("{string} opens {string} in the time dashboard", async (_ctx, _name: string, courseId: string) => {
          anonCallsBefore = recorder.callsWith(ANON_KEY).length;
          // No reporting period in the address, so the dashboard asks for the whole course.
          const url = new URL(`https://time.test/${courseId}/medians`);
          const data = (await loadTimeCourse({ params: { courseid: courseId }, url } as unknown as Parameters<typeof loadTimeCourse>[0])) as { course: typeof timeCourse };
          timeCourse = data.course;
        });
        Then("the time dashboard asked the reader for {string} with the viewer's reader session", (_ctx, path: string) => {
          expect(apiRequests.filter((r) => r.url === path)).toMatchObject([{ method: "GET", credentials: "include", origin: "https://time.test", sessionLogin: "eve", status: 200 }]);
        });
        And("the time dashboard's calendar lists {string} and {string}", (_ctx, a: string, b: string) => {
          expect(timeCourse?.calendarModel.week.rows.map((r) => r.full_name).sort()).toEqual([a, b]);
        });
        And("the time dashboard read nothing from the database directly", () => {
          expect(recorder.callsWith(ANON_KEY).slice(anonCallsBefore)).toEqual([]);
        });
      });
    }
  );

  Rule(
    "While a student is signed in, the reader shall save the student's edits to a whiteboard learning object in a room that only that student's session can read or overwrite.",
    ({ RuleScenario }) => {
      RuleScenario("Each signed-in student's whiteboard edits are saved in their own room", ({ Given, When, Then, And }) => {
        const savesDrawing = async (_ctx: unknown, name: string, courseId: string) => {
          await saveDrawing(name, courseId);
          expect(response.status).toBe(204);
        };
        Given("{string} is signed in to the reader", signedIn);
        And("{string} has saved a drawing on the whiteboard of the first lab of {string}", savesDrawing);
        When("{string} is signed in to the reader", signedIn);
        And("{string} saves a drawing on the whiteboard of the first lab of {string}", savesDrawing);
        Then("the whiteboard of the first lab holds the drawing of {string} for {string} and the drawing of {string} for {string}", (_ctx, a: string, aLogin: string, b: string, bLogin: string) => {
          const scenes = recorder.rows("whiteboard_scenes");
          expect(scenes.find((s) => s.room_id === personalRoom(course, firstLab(), aLogin))?.elements).toEqual([{ id: `${a}-rect`, type: "rectangle" }]);
          expect(scenes.find((s) => s.room_id === personalRoom(course, firstLab(), bLogin))?.elements).toEqual([{ id: `${b}-rect`, type: "rectangle" }]);
          expect(scenes).toHaveLength(2);
        });
        And("the reader gives {string} back only the drawing of {string}", async (_ctx, _viewer: string, owner: string) => {
          const query = new URLSearchParams({ courseId: course.courseId, route: firstLab().route, shared: "false" });
          await answer(await readerRequest("GET", `/api/whiteboard?${query}`));
          expect(response.status).toBe(200);
          expect(body).toMatchObject({ scene: { elements: [{ id: `${owner}-rect` }] } });
        });
        And("a public shared route cannot read {string}'s personal drawing", async (_ctx, owner: string) => {
          const query = new URLSearchParams({ courseId: course.courseId, route: `${firstLab().route}-${owner.toLowerCase()}`, shared: "true" });
          await answer(await readerRequest("GET", `/api/whiteboard?${query}`));
          expect(response.status).toBe(200);
          expect(body).toEqual({ scene: null });
        });
        And("the database gives the anon key no policy on whiteboard_scenes", () => {
          expect(anyAnonPolicy(builtSchema(), "whiteboard_scenes")).toEqual([]);
        });
      });

      RuleScenario("An anonymous visitor's whiteboard edits are not saved", ({ Given, When, Then, And }) => {
        Given("nobody is signed in to the reader", nobodySignedIn);
        When("the browser saves a drawing on the whiteboard of the first lab of {string}", (_ctx, courseId: string) => saveDrawing(null, courseId));
        Then("the reader answers {number}", readerAnswers);
        And("no whiteboard scene is stored", () => {
          expect(recorder.rows("whiteboard_scenes")).toEqual([]);
        });
      });
    }
  );

  Rule("If a request body sent to the reader's server is larger in bytes than the route's limit, then the reader shall answer 413 and write no row.", ({ RuleScenario }) => {
    const noScene = () => {
      expect(recorder.rows("whiteboard_scenes")).toEqual([]);
    };

    RuleScenario("A whiteboard save of three-byte characters one byte over the limit is refused", ({ Given, When, Then, And }) => {
      Given("{string} is signed in to the reader", signedIn);
      When(
        "{string} saves a whiteboard drawing on the first lab of {string} whose body is {number} byte over the limit in three-byte characters",
        async (_ctx, name: string, courseId: string, over: number) => {
          expectCourse(courseId);
          await putWhiteboard(whiteboardBodyOf(name, WHITEBOARD_LIMIT_BYTES + over, "\u20ac"));
        }
      );
      Then("the reader answers {number}", readerAnswers);
      And("no whiteboard scene is stored", noScene);
    });

    RuleScenario("A whiteboard save that declares a length over the limit is refused", ({ Given, When, Then, And }) => {
      Given("{string} is signed in to the reader", signedIn);
      When(
        "{string} saves a small whiteboard drawing on the first lab of {string} whose declared length is {number} byte over the limit",
        async (_ctx, name: string, courseId: string, over: number) => {
          expectCourse(courseId);
          await putWhiteboard(whiteboardBodyOf(name, 200, "a"), { "content-length": String(WHITEBOARD_LIMIT_BYTES + over) });
        }
      );
      Then("the reader answers {number}", readerAnswers);
      And("no whiteboard scene is stored", noScene);
    });

    RuleScenario("A whiteboard save of ASCII characters exactly at the limit is accepted", ({ Given, When, Then, And }) => {
      Given("{string} is signed in to the reader", signedIn);
      When("{string} saves a whiteboard drawing on the first lab of {string} whose body is exactly the limit in ASCII characters", async (_ctx, name: string, courseId: string) => {
        expectCourse(courseId);
        await putWhiteboard(whiteboardBodyOf(name, WHITEBOARD_LIMIT_BYTES, "a"));
      });
      Then("the reader answers {number}", readerAnswers);
      And("the whiteboard of the first lab holds the drawing of {string} for {string}", (_ctx, name: string, login: string) => {
        const scenes = recorder.rows("whiteboard_scenes");
        expect(scenes).toHaveLength(1);
        expect(scenes[0]).toMatchObject({ room_id: personalRoom(course, firstLab(), login), elements: [{ id: `${name}-text`, type: "text" }] });
      });
    });
  });

  /** A shared drawing on `route` of `courseId`, saved by whoever is signed in; its one element names the course and route. */
  const saveShared = async (courseId: string, route: string) => {
    await answer(await readerRequest("PUT", "/api/whiteboard", { courseId, route, shared: true, elements: [{ id: `${tutorsId.value?.name}|${courseId}|${route}`, type: "rectangle" }] }));
  };
  const askShared = async (courseId: string, route: string) => {
    const query = new URLSearchParams({ courseId, route, shared: "true" });
    await answer(await readerRequest("GET", `/api/whiteboard?${query}`));
  };
  const savesSharedOnFirstLab = (_ctx: unknown, courseId: string) => saveShared(courseId, firstLab().route);
  const noScene = () => expect(recorder.rows("whiteboard_scenes")).toEqual([]);
  const closedCourse = (_ctx: unknown, courseId: string, educator: string, whitelisted: string) => {
    course = publishedCourse(courseId, 1, { auth: 1 }, { educators: [educator], whitelist: [whitelisted], students: [] });
  };
  const asksForShared = async (visitor: string, courseId: string) => {
    if (visitor === "a signed-out visitor") nobodySignedIn();
    else await signIn(githubUser(visitor));
    await askShared(courseId, firstLab().route);
  };
  const sharedDrawingOf = (name: string, courseId: string) => ({ scene: { elements: [{ id: `${name}|${courseId}|${firstLab().route}` }] } });

  Rule("If a signed-in user whom a course's whitelist does not admit asks the reader for its time data, then the reader shall answer 403 and read no row.", ({ RuleScenario }) => {
    const seedOne = (_ctx: unknown, login: string, courseId: string) => seedStudents(courseId, [login]);

    RuleScenario("A student the whitelist leaves out is refused", ({ Given, When, Then, And }) => {
      Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
      And("{string} has learning records and calendar rows in {string}", seedOne);
      And("{string} is signed in to the reader", async (_ctx, name: string) => {
        await signIn(githubUser(name));
        // Signing in reads the student's own settings; the rule is about what the refused request reads.
        recorder.tableCalls.length = 0;
        recorder.rpcCalls.length = 0;
      });
      When("the browser asks the reader for the time data of {string}", askTimeData);
      Then("the reader answers {number}", readerAnswers);
      And("no row is read from or written to the database", nothingTouched);
    });

    RuleScenario("A whitelisted student sees their own time", ({ Given, When, Then, And }) => {
      Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
      And("{string} has learning records and calendar rows in {string}", seedOne);
      And("{string} is signed in to the reader", signedIn);
      When("the browser asks the reader for the time data of {string}", askTimeData);
      Then("the reader answers {number}", readerAnswers);
      And("the time data holds the rows of {string} under {string}", (_ctx, _owner: string, login: string) => {
        expect(timeData().calendar.map((r) => r.studentid)).toEqual([login]);
        expect(timeData().learningRecords.map((r) => r.student_id)).toEqual([login]);
      });
    });
  });

  Rule(
    "If a request to save a shared whiteboard names a course that is not published, or one whose whitelist does not admit the signed-in user, then the reader shall answer 404 or 403 and store no scene.",
    ({ RuleScenario }) => {
      RuleScenario("A shared board of a course that is not published is not saved", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("the browser saves a shared drawing on the whiteboard of the first lab of {string}", savesSharedOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("no whiteboard scene is stored", noScene);
      });

      RuleScenario("A student the whitelist leaves out cannot save the course's shared board", ({ Given, When, Then, And }) => {
        Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
        And("{string} is signed in to the reader", signedIn);
        When("the browser saves a shared drawing on the whiteboard of the first lab of {string}", savesSharedOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("no whiteboard scene is stored", noScene);
      });

      RuleScenario("A whitelisted student saves the course's shared board", ({ Given, When, Then, And }) => {
        Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
        And("{string} is signed in to the reader", signedIn);
        When("the browser saves a shared drawing on the whiteboard of the first lab of {string}", savesSharedOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("the shared whiteboard of the first lab of {string} holds the drawing of {string}", (_ctx, courseId: string, name: string) => {
          const scene = recorder.rows("whiteboard_scenes").find((row) => row.room_id === sharedRoom(courseId, firstLab().route));
          expect(scene?.elements).toEqual([{ id: `${name}|${courseId}|${firstLab().route}`, type: "rectangle" }]);
        });
      });
    }
  );

  Rule(
    "If a visitor whom a course's whitelist does not admit asks for one of its shared whiteboards, then the reader shall answer 401 or 403 and return no scene.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenarioOutline("A visitor the whitelist leaves out cannot read the shared board", ({ Given, When, Then, And }, variables) => {
        Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
        And("{string} is signed in to the reader", signedIn);
        And("the browser saves a shared drawing on the whiteboard of the first lab of {string}", async (_ctx, courseId: string) => {
          await savesSharedOnFirstLab(_ctx, courseId);
          expect(response.status).toBe(204);
        });
        When("{string} asks for the shared whiteboard of the first lab of {string}", (_ctx, _visitor: string, courseId: string) => asksForShared(String(variables.visitor), courseId));
        Then("the reader answers with status <status>", () => expect(response.status).toBe(Number(variables.status)));
        And("the answer holds no scene", () => expect(JSON.stringify(body)).not.toContain("|closed-course|"));
      });

      RuleScenario("Anyone can read the shared board of a course open to everyone", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        And("the browser saves a shared drawing on the whiteboard of the first lab of {string}", async (_ctx, courseId: string) => {
          await savesSharedOnFirstLab(_ctx, courseId);
          expect(response.status).toBe(204);
        });
        When("{string} asks for the shared whiteboard of the first lab of {string}", (_ctx, visitor: string, courseId: string) => asksForShared(visitor, courseId));
        Then("the reader answers {number}", readerAnswers);
        And("the answer holds the drawing of {string}", (_ctx, name: string) => expect(body).toMatchObject(sharedDrawingOf(name, course.courseId)));
      });
    }
  );

  const savesSharedOn = (_ctx: unknown, courseId: string) => saveShared(courseId, `/whiteboard/${courseId}/topic-01/board`);

  Rule("If a course's published tutors.json is larger than 16 MiB, then the reader shall stop reading it at that size and answer 503 to a request that needs it.", ({ RuleScenario }) => {
    const MIB = 1024 * 1024;
    let mebibytesRead = 0;
    RuleScenario("A course that never stops sending is given up on", ({ Given, When, Then, And }) => {
      Given("the host of {string} answers with a tutors.json that never ends", (_ctx, courseId: string) => {
        const spaces = new Uint8Array(MIB).fill(0x20);
        const endless = new ReadableStream<Uint8Array>({
          pull(controller) {
            // A reader without a limit would read for ever, so the test gives up at 64 MiB.
            if (mebibytesRead >= 64) return controller.error(new TypeError("the reader read on past 64 MiB"));
            mebibytesRead++;
            controller.enqueue(spaces);
          }
        });
        answerCourseWith(courseId, () => new Response(endless));
      });
      And("{string} is signed in to the reader", signedIn);
      When("the browser saves a shared drawing on the whiteboard of {string}", savesSharedOn);
      Then("the reader answers {number}", readerAnswers);
      And("the reader read at most {number} MiB of {string}", (_ctx, most: number) => {
        expect(mebibytesRead).toBeGreaterThan(16);
        // The stream fills one chunk ahead of what is read.
        expect(mebibytesRead).toBeLessThanOrEqual(most + 1);
      });
      And("no whiteboard scene is stored", noScene);
    });
  });

  Rule(
    "If a course's host redirects its tutors.json to an address inside the reader's own network, then the reader shall answer as it does for a course that is not published, without requesting that address.",
    ({ RuleScenarioOutline }) => {
      RuleScenarioOutline("A redirect into the reader's network is not followed", ({ Given, When, Then, And }, variables) => {
        Given('the host of "bounce-101" redirects its tutors.json to "<address>"', () => {
          answerCourseWith("bounce-101", () => new Response(null, { status: 302, headers: { location: String(variables.address) } }));
        });
        And("{string} is signed in to the reader", signedIn);
        When("the browser saves a shared drawing on the whiteboard of {string}", savesSharedOn);
        Then("the reader answers with status <status>", () => expect(response.status).toBe(Number(variables.status)));
        And('the reader requested nothing from "<address>"', () => {
          expect(outsideRequests).toContain("https://bounce-101.netlify.app/tutors.json");
          expect(outsideRequests).not.toContain(String(variables.address));
        });
      });
    }
  );

  Rule("When a visit to a course is recorded, the reader shall keep at most the first 300 characters of the course's title and of its credits.", ({ RuleScenario }) => {
    RuleScenario("A very long title and credits are cut short", ({ Given, When, Then, And }) => {
      Given("the course {string} is published with a title and credits of {number} characters", (_ctx, courseId: string, length: number) => {
        serveCourseJson(courseId, { title: "t".repeat(length), properties: { credits: "c".repeat(length) } });
      });
      When("the browser reports a visit to {string}", async (_ctx, courseId: string) => {
        await answer(await readerRequest("POST", "/api/courses/visit", { courseId }));
      });
      Then("the reader answers {number}", readerAnswers);
      And("the catalogue record of {string} holds a title and credits of {number} characters", (_ctx, courseId: string, length: number) => {
        const row = recorder.rows("tutors-connect-courses").find((r) => r.course_id === courseId);
        expect(row?.course_record).toMatchObject({ title: "t".repeat(length), credits: "c".repeat(length) });
      });
    });
  });

  Rule("The reader shall store the shared whiteboard of each course and learning object in a room that no other course or learning object shares.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("Shared boards of different courses or learning objects are stored apart", ({ Given, When, Then, And }, variables) => {
      const boards = () => [
        { courseId: String(variables["first course"]), route: String(variables["first route"]) },
        { courseId: String(variables["second course"]), route: String(variables["second route"]) }
      ];
      Given("the course {string} is published with {string} as its educator", (_ctx, _course: string, educator: string) => publishWithEducator(_ctx, boards()[0].courseId, educator));
      And("the course {string} is published with {string} as its educator", (_ctx, _course: string, educator: string) => publishWithEducator(_ctx, boards()[1].courseId, educator));
      And("{string} is signed in to the reader", signedIn);
      When("the browser saves shared drawings on {string} of {string} and on {string} of {string}", async () => {
        for (const board of boards()) {
          await saveShared(board.courseId, board.route);
          expect(response.status, `${board.courseId} ${board.route}`).toBe(204);
        }
      });
      Then("{number} shared whiteboard scenes are stored", (_ctx, count: number) => expect(recorder.rows("whiteboard_scenes")).toHaveLength(count));
      And("the reader gives back each drawing for its own course and route", async () => {
        for (const board of boards()) {
          await askShared(board.courseId, board.route);
          expect(body).toEqual({ scene: expect.objectContaining({ elements: [{ id: `Bob|${board.courseId}|${board.route}`, type: "rectangle" }] }) });
        }
      });
    });
  });

  Rule("Tutors shall give the anon key no read access to the rows of app_errors.", ({ RuleScenario }) => {
    RuleScenario("A browser can report an error but cannot read the error log", ({ When, Then, And }) => {
      When("the database is built from operate/supabase/migrations in order", () => {
        schema = builtSchema();
      });
      Then("a policy lets the anon key insert into app_errors", () => {
        expect(anonPolicies(schema, "app_errors", "INSERT").length).toBeGreaterThan(0);
      });
      And("no policy lets the anon key read app_errors", () => {
        expect(anonPolicies(schema, "app_errors", "SELECT")).toEqual([]);
      });
      And("the error counts the health checks read run as the function's owner and return only app, level and count", () => {
        const fn = schema.functions.get("get_error_counts");
        expect(fn?.securityDefiner).toBe(true);
        expect(fn?.header).toMatch(/returns table\s*\(\s*app text,\s*level text,\s*count bigint\s*\)/i);
      });
    });
  });

  Rule("When a visitor opens the catalogue, the catalogue shall show the number of students without reading any student's profile.", ({ RuleScenario }) => {
    RuleScenario("The student count comes from a count, not from the profiles", ({ Given, When, Then, And }) => {
      let shown = 0;
      Given("{number} students have course-visit profiles", (_ctx, count: number) => {
        recorder.seed("tutors-connect-profiles", Array.from({ length: count }, (_, i) => ({ tutorId: `student${i}`, profile: [] })));
      });
      When("a visitor opens the catalogue", async () => {
        shown = await catalogueService.getStudentCount();
      });
      Then("the catalogue shows {number} students", (_ctx, count: number) => {
        expect(shown).toBe(count);
      });
      And("no student's profile was read", () => {
        expect(recorder.tableCalls.filter((c) => c.table === "tutors-connect-profiles")).toEqual([]);
      });
    });
  });
  const savesPersonalOnFirstLab = async (_ctx: unknown, courseId: string) => {
    await answer(await readerRequest("PUT", "/api/whiteboard", { courseId, route: firstLab().route, shared: false, elements: [{ id: "personal-rect", type: "rectangle" }] }));
  };
  const personalBoardsOf = (login: string) => recorder.rows("whiteboard_scenes").filter((row) => String(row.room_id).startsWith("wb-personal:") && String(row.room_id).endsWith(`:${login}`));
  /** `count` personal boards of `login`, on other courses' learning objects, and with `onFirstLab` one of them on the first lab of the course. */
  const holdsBoards = (login: string, count: number, onFirstLab: boolean) => {
    const rooms = Array.from({ length: count }, (_, n) => `wb-personal:other-course-${n}:${encodeURIComponent(`/whiteboard/other-course-${n}/board`)}:${login}`);
    if (onFirstLab) rooms[0] = personalRoom(course, firstLab(), login);
    recorder.seed("whiteboard_scenes", rooms.map((room_id) => ({ room_id, elements: [], app_state: {}, files: {} })));
  };
  const holdsCount = (_ctx: unknown, login: string, count: number) => expect(personalBoardsOf(login)).toHaveLength(count);

  Rule(
    "If a request to save a personal whiteboard names a course that is not published, or one whose whitelist does not admit the signed-in user, then the reader shall answer 404 or 403 and store no scene.",
    ({ RuleScenario }) => {
      RuleScenario("A personal board of a course that is not published is not saved", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        When("the browser saves a personal drawing on the whiteboard of the first lab of {string}", savesPersonalOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("no whiteboard scene is stored", noScene);
      });

      RuleScenario("A student the whitelist leaves out cannot save a personal board of the course", ({ Given, When, Then, And }) => {
        Given("the course {string} needs sign-in and admits {string} as its educator and {string} from its whitelist", closedCourse);
        And("{string} is signed in to the reader", signedIn);
        When("the browser saves a personal drawing on the whiteboard of the first lab of {string}", savesPersonalOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("no whiteboard scene is stored", noScene);
      });
    }
  );

  Rule(
    "If a signed-in student who holds 50 personal whiteboards saves a personal whiteboard they do not yet hold, then the reader shall answer 409 and store no scene.",
    ({ RuleScenario }) => {
      RuleScenario("A 51st personal board is not saved", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        And("{string} holds {number} personal whiteboards", (_ctx, login: string, count: number) => holdsBoards(login, count, false));
        When("the browser saves a personal drawing on the whiteboard of the first lab of {string}", savesPersonalOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has {number} personal whiteboards stored", holdsCount);
      });

      RuleScenario("A board already held is still saved at the limit", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        And("{string} holds {number} personal whiteboards, one of them on the first lab of {string}", (_ctx, login: string, count: number, courseId: string) => {
          expectCourse(courseId);
          holdsBoards(login, count, true);
        });
        When("the browser saves a personal drawing on the whiteboard of the first lab of {string}", savesPersonalOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has {number} personal whiteboards stored", holdsCount);
      });

      RuleScenario("Another student's boards do not count", ({ Given, When, Then, And }) => {
        Given("{string} is signed in to the reader", signedIn);
        And("{string} holds {number} personal whiteboards", (_ctx, login: string, count: number) => holdsBoards(login, count, false));
        When("the browser saves a personal drawing on the whiteboard of the first lab of {string}", savesPersonalOnFirstLab);
        Then("the reader answers {number}", readerAnswers);
        And("{string} has {number} personal whiteboards stored", holdsCount);
      });
    }
  );

  const sendsPageLoad = async () => answer(await readerRequest("POST", "/api/analytics", { kind: "page-load", courseId: course.courseId, loId: firstLab().route, loType: "lab", day: today() }));
  Rule("If a signed-in student sends more than 120 analytics events within a minute, then the reader shall answer 429 to the rest of that minute's events and record none of them.", ({ RuleScenario }) => {
    RuleScenario("The 121st event within a minute is refused", ({ Given, When, Then, And }) => {
      let before = 0;
      Given("{string} is signed in to the reader", signedIn);
      When("the browser records {number} page loads of the first lab within a minute", async (_ctx, count: number) => {
        for (let i = 0; i < count; i++) await sendsPageLoad();
      });
      Then("the reader answers {number}", readerAnswers);
      When("the browser records one more page load of the first lab", async () => {
        before = recorder.tableCalls.length + recorder.rpcCalls.length;
        await sendsPageLoad();
      });
      Then("the reader answers with status {number}", readerAnswers);
      And("the last page load reached no table", () => expect(recorder.tableCalls.length + recorder.rpcCalls.length).toBe(before));
    });
  });

  const savesShape = async (id: string) => answer(await readerRequest("PUT", "/api/whiteboard", { courseId: course.courseId, route: firstLab().route, shared: false, elements: [{ id, type: "rectangle" }] }));
  Rule("If a signed-in student saves whiteboards more than 60 times within a minute, then the reader shall answer 429 to the rest of that minute's saves and store none of them.", ({ RuleScenario }) => {
    RuleScenario("The 61st save within a minute is refused", ({ Given, When, Then, And }) => {
      Given("{string} is signed in to the reader", signedIn);
      When("the browser saves a personal drawing {number} times within a minute", async (_ctx, count: number) => {
        for (let i = 0; i < count; i++) await savesShape("first");
      });
      Then("the reader answers {number}", readerAnswers);
      When("the browser saves the drawing once more with another shape", () => savesShape("other"));
      Then("the reader answers with status {number}", readerAnswers);
      And("the stored drawing does not hold the other shape", () => {
        const stored = JSON.stringify(recorder.rows("whiteboard_scenes"));
        expect(stored).toContain("first");
        expect(stored).not.toContain("other");
      });
    });
  });

  Rule("If a course is visited more than 60 times within a minute, then the reader shall leave the rest of that minute's visits out of the course's visit count.", ({ RuleScenario }) => {
    RuleScenario("The 61st visit within a minute is not counted", ({ When, Then, And }) => {
      When("the browser reports {number} visits to {string} within a minute", async (_ctx, count: number, courseId: string) => {
        for (let i = 0; i < count; i++) await answer(await readerRequest("POST", "/api/courses/visit", { courseId }));
      });
      Then("the reader answers {number}", readerAnswers);
      And("the visit count of {string} is {number}", (_ctx, courseId: string, count: number) => {
        expect(recorder.rows("tutors-connect-courses").find((row) => row.course_id === courseId)?.visit_count).toBe(count);
      });
    });
  });
});
