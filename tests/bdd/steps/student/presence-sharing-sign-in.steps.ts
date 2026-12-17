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
import { recorder, settle } from "../../support/supabase-recorder.ts";
import type { Course } from "../../../../src/course/model/src/tutors.ts";
import { presenceService } from "../../../../src/services/community/src/services/presence.svelte.ts";
import type { LoRecord } from "../../../../src/services/community/src/types.svelte.ts";
import { tutorsConnectService } from "../../../../src/services/identity/connect/src/services/connect.svelte.ts";
import { tutorsId } from "../../../../src/platform/runes/src/index.svelte.ts";
import { recordPresenceChoice } from "../../../../src/services/identity/connect/src/services/presenceChoice.ts";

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
    expect(presenceService.listeningTo).toBe("");
  };
  const choice = (name: string) => localStorage.getItem(`tutors-consent:${name.toLowerCase()}`);
  const choseHere = (presence: boolean) => (_ctx: unknown, name: string) => recordPresenceChoice(name.toLowerCase(), presence);
  const neverChose = (_ctx: unknown, name: string) => expect(choice(name)).toBeNull();
  const profileSays = (_ctx: unknown, name: string, status: string) => {
    const login = name.toLowerCase();
    recorder.seed("tutors-connect-users", [{ github_id: login, full_name: name, avatar_url: `https://avatars.example/${login}.png`, email: `${login}@example.com`, sentiment: "neutral", online_status: status }]);
  };
  const storedSettingIs = (_ctx: unknown, name: string, status: string) => {
    expect(recorder.rows("tutors-connect-users").find((row) => row.github_id === name.toLowerCase())?.online_status).toBe(status);
  };
  const opensLab = (_ctx: unknown, _name: string, n: number) => openLo(course, lab(n));
  const reportedOn = (_ctx: unknown, name: string, n: number) => {
    const login = name.toLowerCase();
    expect(stored(login)).toEqual([expect.objectContaining({ payload: expect.objectContaining({ loRoute: lab(n).route }) })]);
    expect(readerServer.posts.map((post) => (post.body as LoRecord).loRoute)).toContain(lab(n).route);
    expect(tutorsId.value?.share).toBe("true");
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
      Given("{string} turned off sharing their presence in this browser", choseHere(false));
      When("{string} signs in and opens lab {number} of the course before her setting has loaded", signsInAndOpensBeforeLoaded);
      Then("none of the activity of {string} is stored, sent to the reader's server or broadcast", nothingShared);
      And("sharing stays off for {string}", sharingOff);
    });

    RuleScenario("A student who shares is reported once their setting has loaded", ({ Given, When, Then, And }) => {
      Given("{string} turned on sharing their presence in this browser", choseHere(true));
      When("{string} signs in and opens lab {number} of the course before her setting has loaded", signsInAndOpensBeforeLoaded);
      And("{string} opens lab {number} of the course", opensLab);
      Then("the activity of {string} on lab {number} is stored and sent to the reader's server", reportedOn);
      And("the setting stored with the profile of {string} is {string}", storedSettingIs);
    });
  });

  Rule(
    "When a student signs in, the reader shall keep sharing their presence off if the setting stored with the student's profile says they turned it off elsewhere.",
    ({ RuleScenario }) => {
      RuleScenario("Sharing turned off elsewhere stays off in a browser where it was on", ({ Given, When, Then, And }) => {
        Given("{string} turned on sharing their presence in this browser", choseHere(true));
        And("{string} turned off sharing their presence in another browser", (ctx, name: string) => profileSays(ctx, name, "offline"));
        When("{string} signs in and opens lab {number} of the course", signsInAndOpens);
        Then("none of the activity of {string} is stored, sent to the reader's server or broadcast", nothingShared);
        And("sharing stays off for {string}", sharingOff);
      });
    }
  );

  Rule("While a signed-in student has not turned on sharing their presence in this browser, the reader shall report none of their activity.", ({ RuleScenario }) => {
    RuleScenario("A student who has never chosen shares nothing, whatever an earlier release stored", ({ Given, When, Then, And }) => {
      Given("{string} has never chosen whether to share their presence in this browser", neverChose);
      And("an earlier release stored the setting of {string} as {string}", profileSays);
      When("{string} signs in and opens lab {number} of the course", signsInAndOpens);
      Then("none of the activity of {string} is stored, sent to the reader's server or broadcast", nothingShared);
      And("sharing stays off for {string}", sharingOff);
      And("the setting stored with the profile of {string} is {string}", storedSettingIs);
    });

    RuleScenario("A student who turns sharing on is reported from then on", ({ Given, When, Then, And }) => {
      Given("{string} has never chosen whether to share their presence in this browser", neverChose);
      When("{string} signs in and opens lab {number} of the course", signsInAndOpens);
      And("{string} turns on sharing their presence from the profile menu", async () => {
        tutorsConnectService.toggleShare();
        await settle();
      });
      And("{string} opens lab {number} of the course", opensLab);
      Then("the activity of {string} on lab {number} is stored and sent to the reader's server", reportedOn);
      And("the setting stored with the profile of {string} is {string}", storedSettingIs);
    });
  });
});
