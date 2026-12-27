import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

// The same seams as the other reader scenarios (tests/bdd/support/connect.ts); the browser's windows are the one more.
vi.mock("../../../../src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({
  createClient: (await import("../../support/supabase-recorder.ts")).createClient
}));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => (await import("../../support/supabase-recorder.ts")).publicEnv);
vi.mock("$app/env", () => ({ browser: true, goto: vi.fn() }));
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);

import { freshBrowser, githubUser, labsOf, liveActivityStored, openLo, publishedCourse, signIn } from "../../support/connect.ts";
import { recorder, settle } from "../../support/supabase-recorder.ts";
import { builtCourse, pairedCourse, type FileMap } from "../../../support/second-screen-courses.ts";
import { LAPTOP, MONITOR, pass, StudentBrowser, type ReaderWindow } from "../../../support/second-screen-windows.ts";
import { LiveLab } from "../../../../src/services/course/src/course/services/live-lab.ts";
import { secondScreen } from "../../../../src/services/community/src/services/second-screen.svelte.ts";
import { tutorsConnectService } from "../../../../src/services/identity/connect/src/services/connect.svelte.ts";
import { contentLocks, currentCourse, isEducator, locksLoaded } from "../../../../src/platform/runes/src/index.svelte.ts";
import { besideLab, itemsBeside } from "../../../../src/ui/navigation/src/second-screen/beside-lab.ts";
import type { Course, Lab, Lo } from "../../../../src/course/model/src/tutors.ts";

const feature = await loadFeature("tests/bdd/features/student/second-screen.feature");

describeFeature(feature, ({ Background, Rule, AfterEachScenario }) => {
  let files: FileMap;
  let frontMatter: string;
  let built: Course | undefined;
  let student: StudentBrowser;
  let main: ReaderWindow;

  const course = () => (built ??= builtCourse({ ...pairedCourse(frontMatter), ...files }));
  const labNamed = (name: string) => [...course().loIndex.values()].find((lo) => lo.type === "lab" && lo.route.endsWith(`/${name}`))!;
  /** The main window opens a step of a lab, as the lab page does. */
  const mainOpens = (lab: string, step = "Setup") => {
    const page = new LiveLab(course(), labNamed(lab) as Lab, labNamed(lab).route);
    page.setActivePage(encodeURI(step));
    const beside = besideLab(page);
    main.screen.besideLab(beside);
    return beside;
  };
  const opensSecondScreen = async () => {
    currentCourse.value = course();
    main = student.openWindow(labNamed("book-a").route);
    const { beside, list } = mainOpens("book-a");
    main.screen.open(beside ?? list);
    await pass(0);
  };
  const second = () => student.windows.find((candidate) => candidate !== main)!;
  const secondShows = (_ctx: unknown, address: string) => expect(second().path).toBe(address);
  const wait = (_ctx: unknown, seconds: number) => pass(seconds);

  const anotherLab = (_ctx: unknown, lab: string, talk: string) => {
    Object.assign(files, {
      "topic-01/unit-4/topic.md": "# Unit 4\n",
      [`topic-01/unit-4/${lab}/01.Setup.md`]: "# Setup\n",
      [`topic-01/unit-4/${talk}/talk.md`]: "# Talk B\n",
      [`topic-01/unit-4/${talk}/talk.pdf`]: "%PDF"
    });
  };
  const twoTalks = () => void Object.assign(files, { "topic-01/unit-1/talk-2/talk.md": "# Talk two\n", "topic-01/unit-1/talk-2/talk.pdf": "%PDF" });
  const pairsStep = (_ctx: unknown, step: string, target: string) => {
    frontMatter = `secondScreen:\n  steps:\n    ${step}: ${target}`;
  };
  const openBeside = async (_ctx: unknown, _lab: string) => opensSecondScreen();
  const movesToLab = (_ctx: unknown, lab: string) => void mainOpens(lab);
  const movesToStep = (_ctx: unknown, step: string) => void mainOpens("book-a", step);
  const keeps = () => second().screen.setPinned(true);

  Background(({ Given }) => {
    Given("a topic with a lab {string}, and a talk {string} and a note {string} beside it", () => {
      freshBrowser();
      vi.useFakeTimers();
      files = {};
      frontMatter = "";
      built = undefined;
      student = new StudentBrowser();
      contentLocks.value = new Map();
      isEducator.value = false;
    });
  });

  AfterEachScenario(() => {
    // Two scenarios share the pair of the page's own service, and only one main window can hold it.
    main.crash();
    tutorsConnectService.stopTimer();
    vi.useRealTimers();
  });

  Rule(
    "When a student opens the second screen from a lab, the reader shall show in a second window what the lecturer paired with the lab, or else the only talk in the lab's own folder.",
    ({ RuleScenario }) => {
      RuleScenario("The only talk beside the lab", ({ When, Then }) => {
        When("the student opens the second screen from the lab", opensSecondScreen);
        Then("a second window shall show {string}", secondShows);
      });
      RuleScenario("The note the lecturer paired with the lab", ({ Given, When, Then }) => {
        Given("the lab's first step says {string}", (_ctx, written: string) => {
          frontMatter = written;
        });
        When("the student opens the second screen from the lab", opensSecondScreen);
        Then("a second window shall show {string}", secondShows);
      });
    }
  );

  Rule("When the main window moves to another lab, the reader shall show on the second screen what goes with that lab.", ({ RuleScenario }) => {
    RuleScenario("The next lab's talk", ({ Given, And, When, Then }) => {
      Given("another lab {string} in a unit with its own talk {string}", anotherLab);
      And("the student has the second screen open beside the lab {string}", openBeside);
      When("the main window moves to the lab {string}", movesToLab);
      Then("the second window shall show {string}", secondShows);
    });
    RuleScenario("What the student chose for a lab is shown when they come back to it", ({ Given, And, When, Then }) => {
      Given("another lab {string} in a unit with its own talk {string}", anotherLab);
      And("the topic has two talks beside the lab {string}", twoTalks);
      And("the student has the second screen open beside the lab {string}", openBeside);
      When("the student chooses {string} on the second screen", (_ctx, address: string) => {
        second().screen.choose(address);
        second().goTo(address);
      });
      And("the main window moves to the lab {string} and back to {string}", (_ctx, there: string, back: string) => {
        mainOpens(there);
        expect(second().path).toBe("/talk/paired/topic-01/unit-4/talk-b");
        mainOpens(back);
      });
      Then("the second window shall show {string}", secondShows);
    });
  });

  Rule("While the student keeps a page on the second screen, the reader shall leave the second screen on that page when the main window moves.", ({ RuleScenario }) => {
    RuleScenario("A kept page stays", ({ Given, And, When, Then }) => {
      Given("another lab {string} in a unit with its own talk {string}", anotherLab);
      And("the student has the second screen open beside the lab {string}", openBeside);
      And("the student keeps the page on the second screen", keeps);
      When("the main window moves to the lab {string}", movesToLab);
      Then("the second window shall show {string}", secondShows);
    });
    RuleScenario("A page let go catches up with the main window", ({ Given, And, When, Then }) => {
      Given("another lab {string} in a unit with its own talk {string}", anotherLab);
      And("the student has the second screen open beside the lab {string}", openBeside);
      And("the student keeps the page on the second screen", keeps);
      When("the main window moves to the lab {string}", movesToLab);
      And("the student lets the page go", () => second().screen.setPinned(false));
      Then("the second window shall show {string}", secondShows);
    });
  });

  Rule("If nothing goes with a lab by itself, then the reader shall list on the second screen the talks, notes and videos of the lab's topic that are open to the student.", ({ RuleScenario }) => {
    const listed = () => itemsBeside(labNamed("book-a")).map(({ title }) => title);
    RuleScenario("Two talks beside the lab", ({ Given, When, Then, And }) => {
      Given("the topic has two talks beside the lab {string}", twoTalks);
      When("the student opens the second screen from the lab", opensSecondScreen);
      Then("a second window shall show {string}", secondShows);
      And("its list shall start with {string}", (_ctx, titles: string) => expect(listed().slice(0, 3).join(", ")).toBe(titles));
    });
    RuleScenario("A locked talk is not offered", ({ Given, And, When, Then }) => {
      Given("the topic has two talks beside the lab {string}", twoTalks);
      And("the lecturer has locked every talk and video of the topic", () => {
        course().hasEnrollment = true;
        locksLoaded.value = true;
        const locked = [...course().loIndex.values()].filter((lo) => ["talk", "paneltalk", "panelvideo"].includes(lo.type)).flatMap((lo) => [lo.route, lo.video].filter(Boolean));
        contentLocks.value = new Map(locked.map((route) => [route, true]));
      });
      When("the student opens the second screen from the lab", opensSecondScreen);
      Then("a second window shall show {string}", secondShows);
      And("its list shall be {string}", (_ctx, titles: string) => expect(listed().join(", ")).toBe(titles));
    });
  });

  // The second screen's own reader, with its analytics and presence: the page's one service, in a window named as the
  // second of a pair. It is started once, as a page starts it once, so every scenario pairs a new main window with it.
  const PAIR = "42-42";
  const signedIn = new StudentBrowser();
  let published: Course;
  let started = false;
  const pagesLive = () => liveActivityStored("Alice").length;
  const pageLoads = () => recorder.rpcCalls.filter((call) => call.fn === "record_page_view").length;
  const heartbeats = () => recorder.rpcCalls.filter((call) => call.fn === "record_heartbeat").length;
  const talkOnSecondScreen = async () => {
    vi.stubGlobal("window", { localStorage, name: `tutors-second-screen:${PAIR}`, addEventListener: () => {} });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("location", { pathname: "/talk/cs101/topic-01/talk-1", search: "", hash: "" });
    vi.stubGlobal("document", { hidden: false, addEventListener: () => {} });
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor(name: string) {
          return signedIn.openChannel(name);
        }
      }
    );
    main = signedIn.openWindow("/lab/cs101/topic-01/lab-01", "", new Map([["tutors-second-screen-pair", PAIR]]));
    if (!started) secondScreen.start(() => {});
    started = true;
    await pass(1);
    expect(secondScreen.following.value).toBe(true);
    vi.useRealTimers();
    published = publishedCourse("cs101", 2);
    await signIn(githubUser("Alice"));
    // The page the window was sent to: the lab that stands for a talk here differs from it only in kind.
    main.screen.besideLab({ lab: `/lab/cs101/${Math.random()}`, step: "Setup", beside: labsOf(published)[0].route, list: "/second-screen/cs101" });
    secondScreen.arrived(labsOf(published)[0].route);
    await openLo(published, labsOf(published)[0]);
    vi.useFakeTimers();
    tutorsConnectService.startTimer();
  };
  const closesMain = () => main.close();
  const opensLab = async () => {
    const lab: Lo = labsOf(published)[1];
    secondScreen.arrived(lab.route);
    vi.useRealTimers();
    await openLo(published, lab);
  };
  const counted = async (_ctx: unknown, loads: number, live: number) => {
    vi.useRealTimers();
    await settle();
    expect([pageLoads(), pagesLive()]).toEqual([loads, live]);
  };

  Rule("While the main window and the second screen are both in view, the reader shall record the student's time from the main window alone.", ({ RuleScenario }) => {
    const recorded = async (_ctx: unknown, periods: number) => {
      vi.useRealTimers();
      await settle();
      expect(heartbeats()).toBe(periods);
    };
    RuleScenario("Both windows in view", ({ Given, When, Then, And }) => {
      Given("a signed-in student has a lab in the main window and a talk on the second screen", talkOnSecondScreen);
      When("{number} seconds pass", wait);
      Then("the main window shall be the one that records time", () => expect(main.screen.countsTime()).toBe(true));
      And("the second screen shall have recorded {number} periods of 30 seconds", recorded);
    });
    RuleScenario("The main window is minimised", ({ Given, When, And, Then }) => {
      Given("a signed-in student has a lab in the main window and a talk on the second screen", talkOnSecondScreen);
      When("the student minimises the main window", () => main.setHidden(true));
      And("{number} seconds pass", wait);
      Then("the second screen shall have recorded {number} periods of 30 seconds", recorded);
    });
  });

  Rule("Where the browser can place windows and the student allows it, the reader shall fill the monitor the main window is not on with the second screen.", ({ RuleScenario }) => {
    RuleScenario("The student allows it", ({ Given, When, Then }) => {
      Given("the student has a laptop and a monitor, and lets the reader place windows", () => {
        student.screens = [LAPTOP, MONITOR];
      });
      When("the student opens the second screen from the lab", opensSecondScreen);
      Then("the second window shall fill the monitor", () => expect(second().bounds).toEqual(MONITOR));
    });
    RuleScenario("The student refuses", ({ Given, When, Then, And }) => {
      Given("the student has a laptop and a monitor, and does not let the reader place windows", () => {
        student.screens = [LAPTOP, MONITOR];
        student.placementRefused = true;
      });
      When("the student opens the second screen from the lab", opensSecondScreen);
      Then("a second window shall show {string}", secondShows);
      And("the second window shall stay where the browser put it", () => expect(second().bounds).toBeUndefined());
    });
  });

  Rule("When the main window moves to a lab step the lecturer paired, the reader shall show on the second screen what that step is paired with, at the slide the lecturer named.", ({ RuleScenario }) => {
    RuleScenario("A step paired with a slide", ({ Given, And, When, Then }) => {
      Given("the lab's first step pairs the step {string} with {string}", pairsStep);
      And("the student has the second screen open beside the lab {string}", openBeside);
      When("the main window moves to the step {string}", movesToStep);
      Then("the second window shall show {string}", secondShows);
    });
    RuleScenario("The next step is not paired", ({ Given, And, When, Then }) => {
      Given("the lab's first step pairs the step {string} with {string}", pairsStep);
      And("the student has the second screen open beside the lab {string}", openBeside);
      When("the main window moves to the step {string}", movesToStep);
      And("the main window moves to the step {string}", movesToStep);
      Then("the second window shall show {string}", secondShows);
    });
  });

  Rule("When the main window closes, the reader shall make the second screen an ordinary reader window.", ({ RuleScenario }) => {
    RuleScenario("The main window is closed", ({ Given, When, And, Then }) => {
      Given("the student has the second screen open beside the lab {string}", openBeside);
      When("the student closes the main window", closesMain);
      And("{number} seconds pass", wait);
      Then("the second window shall no longer follow", () => expect(second().screen.following.value).toBe(false));
    });
    RuleScenario("The main window is only reloaded", ({ Given, When, And, Then }) => {
      Given("the student has the second screen open beside the lab {string}", openBeside);
      When("the student reloads the main window", () => main.reload());
      And("{number} seconds pass", wait);
      Then("the second window shall still follow", () => expect(second().screen.following.value).toBe(true));
    });
  });

  Rule(
    "While a second screen follows a main window, the reader shall report the student's place to Tutors Live from the main window alone, and count no page load for a page the second screen followed to.",
    ({ RuleScenario }) => {
      RuleScenario("The second screen follows to a talk", ({ Given, Then }) => {
        Given("a signed-in student has a lab in the main window and a talk on the second screen", talkOnSecondScreen);
        Then("the second screen shall have counted {number} page loads and reported {number} pages to Tutors Live", counted);
      });
      RuleScenario("The student picks another page on the second screen", ({ Given, When, Then }) => {
        Given("a signed-in student has a lab in the main window and a talk on the second screen", talkOnSecondScreen);
        When("the student opens a lab on the second screen", opensLab);
        Then("the second screen shall have counted {number} page loads and reported {number} pages to Tutors Live", counted);
      });
      RuleScenario("The main window has gone", ({ Given, When, And, Then }) => {
        Given("a signed-in student has a lab in the main window and a talk on the second screen", talkOnSecondScreen);
        When("the student closes the main window", closesMain);
        And("{number} seconds pass", wait);
        And("the student opens a lab on the second screen", opensLab);
        Then("the second screen shall have counted {number} page loads and reported {number} pages to Tutors Live", counted);
      });
    }
  );
});
