import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

// The seams: Supabase (by the path product code resolves, and by name for a hoisted install), the public env,
// SvelteKit and the identity adapter. Everything between them is product code.
vi.mock("../../../../src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => (await import("../../support/supabase-recorder.ts")).publicEnv);
// `$app/env` and `$app/navigation` are aliased to one stub file, so one mock serves both.
vi.mock("$app/env", () => ({ browser: true, goto: vi.fn() }));
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);

import { ALL_COURSES_CHANNEL, freshBrowser, githubUser, labsOf, liveWatcher, openLo, publishedCourse, readerServer } from "../../support/connect.ts";
import { setReaderSession } from "../../support/reader-api.ts";
import { browserStorage, recorder, settle } from "../../support/supabase-recorder.ts";
import type { Course } from "../../../../src/course/model/src/tutors.ts";
import { presenceService } from "../../../../src/services/community/src/services/presence.svelte.ts";
import type { LoRecord } from "../../../../src/services/community/src/types.svelte.ts";
import { tutorsConnectService } from "../../../../src/services/identity/connect/src/services/connect.svelte.ts";
import { tutorsId } from "../../../../src/platform/runes/src/index.svelte.ts";

const feature = await loadFeature("tests/bdd/features/student/presence-sharing-sign-in.feature");

describeFeature(feature, ({ Background, Rule, AfterEachScenario }) => {
  let course: Course;

  const lab = (n: number) => labsOf(course)[n - 1];
  const broadcasts = () => [...recorder.sentOn(course.courseId), ...recorder.sentOn(ALL_COURSES_CHANNEL)].map((message) => message.payload as LoRecord);
  const stored = (login: string) => recorder.rows("tutors-connect-latest").filter((row) => row.student_id === login);

  /**
   * What the reader's root layout and course layout do when a student arrives signed in: the layout starts
   * loading the student's setting, and the course page opens without waiting for it.
   */
  const signsInAndOpensBeforeLoaded = async (_ctx: unknown, name: string) => {
    const user = githubUser(name);
    setReaderSession(user);
    const loading = tutorsConnectService.reconnect(user);
    await openLo(course, lab(1));
    await loading;
    // The course layout's effect runs again when the preference resolves, without a navigation.
    tutorsConnectService.learningEvent({});
    await settle();
  };
  const signsInAndOpens = async (_ctx: unknown, name: string) => {
    const user = githubUser(name);
    setReaderSession(user);
    await tutorsConnectService.reconnect(user);
    await settle();
    await openLo(course, lab(1));
  };
  const nothingShared = (_ctx: unknown, name: string) => {
    const login = name.toLowerCase();
    expect(stored(login)).toEqual([]);
    expect(readerServer.posts).toEqual([]);
    expect(broadcasts()).toEqual([]);
  };
  const sharingOff = () => {
    expect(tutorsId.value?.share).toBe("false");
    expect(localStorage.share).toBe("false");
    expect(presenceService.listeningTo).toBe("");
  };

  AfterEachScenario(() => {
    presenceService.stopPresenceListener();
    vi.useRealTimers();
  });

  Background(({ Given, And }) => {
    Given("the course {string} is published with {number} labs", (_ctx, courseId: string, labCount: number) => {
      freshBrowser();
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      course = publishedCourse(courseId, labCount);
    });
    And("a live dashboard is watching the course and the platform feeds", () => {
      liveWatcher(course.courseId, "live-tab-1");
      liveWatcher(ALL_COURSES_CHANNEL, "live-tab-2");
    });
  });

  Rule("If a student who has turned off sharing their presence signs in, then the reader shall report none of their activity while their setting loads.", ({ RuleScenario }) => {
    RuleScenario("The first page opened after sign-in is not shared", ({ Given, When, Then, And }) => {
      Given("{string} turned off sharing their presence in this browser", () => {
        localStorage.share = "false";
      });
      When("{string} signs in and opens lab {number} of the course before her setting has loaded", signsInAndOpensBeforeLoaded);
      Then("none of the activity of {string} is stored, sent to the reader's server or broadcast", nothingShared);
      And("sharing stays off for {string}", sharingOff);
    });

    RuleScenario("A student who shares is reported once their setting has loaded", ({ Given, When, Then, And }) => {
      Given("{string} has never turned off sharing their presence", () => {
        expect(localStorage.share).toBeUndefined();
      });
      When("{string} signs in and opens lab {number} of the course before her setting has loaded", signsInAndOpensBeforeLoaded);
      And("{string} opens lab {number} of the course", (_ctx, _name: string, n: number) => openLo(course, lab(n)));
      Then("the activity of {string} on lab {number} is stored and sent to the reader's server", (_ctx, name: string, n: number) => {
        const login = name.toLowerCase();
        expect(stored(login)).toEqual([expect.objectContaining({ payload: expect.objectContaining({ loRoute: lab(n).route }) })]);
        expect(readerServer.posts.map((post) => (post.body as LoRecord).loRoute)).toContain(lab(n).route);
        expect(tutorsId.value?.share).toBe("true");
      });
      And("lab {number} has one page load and one presence report for {string}", (_ctx, n: number, name: string) => {
        const route = lab(n).route;
        const row = recorder.rows("learning_records").find((r) => r.course_id === course.courseId && r.student_id === name.toLowerCase() && r.lo_id === route);
        expect(row).toMatchObject({ count: 1 });
        expect(readerServer.posts.filter((post) => (post.body as LoRecord).loRoute === route)).toHaveLength(1);
      });
      And("the setting stored with the profile of {string} is to share", (_ctx, name: string) => {
        expect(recorder.rows("tutors-connect-users").find((row) => row.github_id === name.toLowerCase())?.online_status).toBe("online");
      });
    });
  });

  Rule("When a student signs in on a browser that holds no sharing setting, the reader shall use the setting stored with the student's profile.", ({ RuleScenario }) => {
    RuleScenario("Sharing turned off elsewhere stays off in a new browser", ({ Given, When, Then, And }) => {
      Given("{string} turned off sharing their presence in another browser", (_ctx, name: string) => {
        const login = name.toLowerCase();
        recorder.seed("tutors-connect-users", [{ github_id: login, full_name: name, avatar_url: `https://avatars.example/${login}.png`, email: `${login}@example.com`, sentiment: "neutral", online_status: "offline" }]);
        expect(localStorage.share).toBeUndefined();
      });
      When("{string} signs in and opens lab {number} of the course", signsInAndOpens);
      Then("none of the activity of {string} is stored, sent to the reader's server or broadcast", nothingShared);
      And("sharing stays off for {string}", sharingOff);
    });

    RuleScenario("Sharing left on stays on in a new browser", ({ Given, When, Then }) => {
      Given("{string} signed in on another browser and kept sharing her presence", async (_ctx, name: string) => {
        const user = githubUser(name);
        setReaderSession(user);
        await tutorsConnectService.reconnect(user);
        await settle();
        await openLo(course, lab(2));
        // The other browser is closed: this one holds no setting, and the activity that one sent is not this test's.
        presenceService.stopPresenceListener();
        const storage = browserStorage();
        vi.stubGlobal("localStorage", storage);
        vi.stubGlobal("window", { localStorage: storage });
        recorder.rows("tutors-connect-latest").length = 0;
        readerServer.posts.length = 0;
      });
      When("{string} signs in and opens lab {number} of the course", signsInAndOpens);
      Then("the activity of {string} on lab {number} is stored and sent to the reader's server", (_ctx, name: string, n: number) => {
        expect(stored(name.toLowerCase())).toEqual([expect.objectContaining({ payload: expect.objectContaining({ loRoute: lab(n).route }) })]);
        expect(readerServer.posts.map((post) => (post.body as LoRecord).loRoute)).toContain(lab(n).route);
        expect(tutorsId.value?.share).toBe("true");
      });
    });
  });
});
