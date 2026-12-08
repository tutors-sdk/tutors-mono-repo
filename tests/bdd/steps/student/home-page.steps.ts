import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

// The seams: Supabase (by the path the store adapter resolves, and by name), the environment and SvelteKit.
// The home service, the data API adapter, the reader's /api/home and /api/bookmarks routes and the store are product code.
vi.mock("../../../../packages/adapters/driven/store-supabase/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => {
  const { publicEnv } = await import("../../support/supabase-recorder.ts");
  const { READER_ORIGIN } = await import("../../support/reader-api.ts");
  return Object.assign(publicEnv, { PUBLIC_READER_URL: READER_ORIGIN });
});
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);
vi.mock("$app/env", () => ({ browser: true, building: false, goto: vi.fn() }));

import {
  freshBrowser,
  githubUser,
  labsOf,
  publishedCourse,
  signIn,
} from "../../support/connect.ts";
import {
  apiRequests,
  readerRequest,
  serveCourseJson,
  setReaderSession,
  takeCourseHostDown,
} from "../../support/reader-api.ts";
import { recorder } from "../../support/supabase-recorder.ts";
import type {
  Course,
  Lab,
  Lo,
} from "../../../../packages/jsr/model/src/tutors.ts";

import type { CourseVisit } from "../../../../packages/adapters/driving/svelte-state/src/connect/types.ts";
import { tutorsConnectService } from "../../../../packages/adapters/driving/svelte-state/src/connect/services/connect.svelte.ts";
import { bookmarkService, loadBookmarks, loadProgress, teachingVisits, type HomeBookmarks, type HomeProgress } from "../../../../packages/adapters/driving/svelte-state/src/connect/services/home.svelte.ts";
import { tutorsId } from "../../../../packages/adapters/driving/svelte-state/src/index.svelte.ts";
import { localStorageProfile } from "../../../../packages/adapters/driven/profile-localstorage/src/index.ts";

/** What the home page's CourseList loads once someone is (or is not) signed in. */
type HomeView = { visits: CourseVisit[]; progress: HomeProgress; bookmarks: HomeBookmarks };
async function loadHome(): Promise<HomeView> {
  const [visits, progress, bookmarks] = await Promise.all([tutorsConnectService.getCourseVisits(), loadProgress(), loadBookmarks()]);
  return { visits, progress, bookmarks };
}

const feature = await loadFeature(
  "tests/bdd/features/student/home-page.feature",
);

describeFeature(feature, ({ Background, Rule }) => {
  const courses = new Map<string, Course>();
  let login = "";
  let home: HomeView;

  const lab = (courseId: string, n: number): Lo =>
    labsOf(courses.get(courseId)!)[n - 1];
  const firstStep = (courseId: string, n: number): Lo =>
    (lab(courseId, n) as Lab).los[0];
  const hoursAgo = (hours: number) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();

  function visit(courseId: string, hours = 1) {
    return {
      id: courseId,
      title: courses.get(courseId)!.title,
      lastVisit: hoursAgo(hours),
      credits: "",
      visits: 1,
    };
  }
  function record(courseId: string, lo: Lo, hours: number) {
    recorder.seed("learning_records", [
      {
        course_id: courseId,
        student_id: login,
        lo_id: lo.route,
        date_last_accessed: hoursAgo(hours),
        duration: 2,
        count: 1,
        type: lo.type,
      },
    ]);
  }
  function progressOf(courseId: string) {
    expect(home.progress.kind).toBe("ready");
    return home.progress.kind === "ready"
      ? home.progress.courses[courseId]
      : undefined;
  }

  const signedIn = async (_ctx: unknown, name: string) => {
    const user = githubUser(name);
    login = user.login;
    recorder.seed("tutors-connect-profiles", [
      { tutorId: login, profile: [visit("web-dev-101")] },
    ]);
    await signIn(user);
  };
  const loadsProgressOf = async (_ctx: unknown, name: string) => {
    expect(login).toBe(githubUser(name).login);
    home = await loadHome();
  };
  const withLabsOneAndTwo = (
    _ctx: unknown,
    _name: string,
    courseId: string,
  ) => {
    record(courseId, lab(courseId, 1), 3);
    record(courseId, lab(courseId, 2), 2);
    record(courseId, firstStep(courseId, 2), 1);
  };
  const showsOpened = (
    _ctx: unknown,
    courseId: string,
    opened: number,
    total: number,
  ) => {
    expect(progressOf(courseId)).toMatchObject({ opened, total });
  };

  let response: Response;
  const bookmarkRows = (who: string) =>
    recorder.rows("tutors_bookmarks").filter((r) => r.login === who);
  const bookmarksOnHome = () => {
    expect(Array.isArray(home.bookmarks)).toBe(true);
    return Array.isArray(home.bookmarks) ? home.bookmarks : [];
  };
  const bookmarkLab = async (
    _ctx: unknown,
    _name: string,
    n: number,
    courseId: string,
  ) => {
    expect(await bookmarkService.toggle(courseId, lab(courseId, n).route)).toBe(
      true,
    );
  };
  const askToBookmark = async (
    courseId: string,
    body: Record<string, unknown>,
  ) => {
    response = await readerRequest("PUT", "/api/bookmarks", {
      courseId,
      ...body,
    });
  };

  Background(({ Given }) => {
    Given(
      "the course {string} is published with {number} labs",
      (_ctx, courseId: string, labs: number) => {
        freshBrowser();
        courses.clear();
        login = "";
        courses.set(courseId, publishedCourse(courseId, labs));
      },
    );
  });

  Rule(
    "When a signed-in student selects Continue on a course on the home page, the reader shall open the learning object the student last opened in that course.",
    ({ RuleScenario }) => {
      RuleScenario(
        "Continue leads to the last lab opened",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} last opened lab {number} of {string}, after lab {number}",
            (
              _ctx,
              _name: string,
              last: number,
              courseId: string,
              first: number,
            ) => {
              record(courseId, lab(courseId, first), 2);
              record(courseId, lab(courseId, last), 1);
            },
          );
          When("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "Continue on {string} leads to lab {number} of {string}",
            (_ctx, courseId: string, n: number) => {
              expect(progressOf(courseId)?.continueAt).toEqual({
                route: lab(courseId, n).route,
                title: lab(courseId, n).title,
              });
            },
          );
        },
      );

      RuleScenario(
        "Continue leads to the lab step last opened",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} last opened the first step of lab {number} of {string}",
            (_ctx, _name: string, n: number, courseId: string) => {
              record(courseId, lab(courseId, 1), 2);
              record(courseId, firstStep(courseId, n), 1);
            },
          );
          When("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "Continue on {string} leads to the first step of lab {number} of {string}",
            (_ctx, courseId: string, n: number) => {
              expect(progressOf(courseId)?.continueAt).toEqual({
                route: firstStep(courseId, n).route,
                title: lab(courseId, n).title,
              });
            },
          );
        },
      );
    },
  );

  Rule(
    "While a signed-in student has learning records for a course, the reader shall show on the home page the number of that course's learning objects the student has opened out of the number the course publishes.",
    ({ RuleScenario }) => {
      RuleScenario(
        "Progression counts the labs opened",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} has learning records for labs 1 and 2 of {string} and for the first step of lab 2",
            withLabsOneAndTwo,
          );
          When("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "{string} shows {number} of {number} learning objects opened",
            showsOpened,
          );
        },
      );

      RuleScenario(
        "No learning records, nothing opened",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} has no learning records for {string}",
            (_ctx, _name: string, courseId: string) => {
              expect(
                recorder
                  .rows("learning_records")
                  .filter((r) => r.course_id === courseId),
              ).toEqual([]);
            },
          );
          When("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "{string} shows {number} of {number} learning objects opened and no Continue",
            (_ctx, courseId: string, opened: number, total: number) => {
              expect(progressOf(courseId)).toEqual({
                opened,
                total,
                continueAt: null,
              });
            },
          );
        },
      );
    },
  );

  Rule(
    "While no one is signed in, the reader shall show on the home page the courses stored in the browser without progression or bookmarks.",
    ({ RuleScenario }) => {
      RuleScenario(
        "A visitor who is not signed in sees no progression",
        ({ Given, When, Then, And }) => {
          Given(
            "nobody is signed in and the browser has visited {string}",
            async (_ctx, courseId: string) => {
              await localStorageProfile().saveCourseVisits("", [visit(courseId)]);
            },
          );
          When("the home page loads", async () => {
            home = await loadHome();
          });
          Then(
            "{string} is listed without progression or bookmarks",
            (_ctx, courseId: string) => {
              expect(home.visits.map((v) => v.id)).toEqual([courseId]);
              expect(home.progress).toEqual({ kind: "signed-out" });
              expect(home.bookmarks).toBeNull();
            },
          );
          And("the reader asks the data API for nothing", () => {
            expect(apiRequests).toEqual([]);
          });
        },
      );

      RuleScenario(
        "A signed-in student sees progression",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} has learning records for labs 1 and 2 of {string} and for the first step of lab 2",
            withLabsOneAndTwo,
          );
          When("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "{string} shows {number} of {number} learning objects opened",
            showsOpened,
          );
        },
      );
    },
  );

  Rule(
    "If the reader's data API does not answer while a signed-in student's home page loads, then the reader shall show progression and bookmarks as unavailable instead of as empty.",
    ({ RuleScenario }) => {
      RuleScenario("The data API is down", ({ Given, And, When, Then }) => {
        Given("{string} is signed in", signedIn);
        And("the reader's data API is down", () => {
          const reader = globalThis.fetch as typeof fetch & {
            fallback?: typeof fetch;
          };
          const down = async (...[input, init]: Parameters<typeof fetch>) => {
            const raw =
              typeof input === "string"
                ? input
                : input instanceof URL
                  ? input.toString()
                  : input.url;
            if (raw.startsWith("/api/")) throw new TypeError("fetch failed");
            return reader(input, init);
          };
          vi.stubGlobal(
            "fetch",
            Object.assign(down, { fallback: reader.fallback }),
          );
        });
        When("the home page loads the progress of {string}", loadsProgressOf);
        Then("progression and bookmarks are shown as unavailable", () => {
          expect(home.progress).toEqual({ kind: "unavailable" });
          expect(home.bookmarks).toBe("unavailable");
        });
      });

      RuleScenario("The course host is down", ({ Given, And, When, Then }) => {
        Given("{string} is signed in", signedIn);
        And(
          "{string} has opened {string}, whose host is down and has never been read",
          (_ctx, _name: string, courseId: string) => {
            courses.set(courseId, publishedCourse(courseId, 2));
            takeCourseHostDown(courseId);
            const row = recorder
              .rows("tutors-connect-profiles")
              .find((r) => r.tutorId === login)!;
            (row.profile as unknown[]).unshift(visit(courseId, 0.5));
          },
        );
        When("the home page loads the progress of {string}", loadsProgressOf);
        Then(
          "{string} shows its progression as unavailable",
          (_ctx, courseId: string) => {
            expect(progressOf(courseId)).toBeNull();
            expect(progressOf("web-dev-101")).toMatchObject({ total: 4 });
          },
        );
      });
    },
  );

  Rule(
    "When a signed-in student bookmarks a learning object, the reader shall list that learning object under bookmarks on the student's home page.",
    ({ RuleScenario }) => {
      RuleScenario(
        "A bookmarked lab is listed on the home page",
        ({ Given, When, And, Then }) => {
          Given("{string} is signed in", signedIn);
          When("{string} bookmarks lab {number} of {string}", bookmarkLab);
          And("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "the bookmarks list lab {number} of {string} with the title the course gives it",
            (_ctx, n: number, courseId: string) => {
              expect(bookmarksOnHome()).toMatchObject([
                {
                  courseId,
                  loRoute: lab(courseId, n).route,
                  title: lab(courseId, n).title,
                  loType: "lab",
                },
              ]);
            },
          );
        },
      );

      RuleScenario(
        "A lab step is bookmarked under its lab's title",
        ({ Given, When, And, Then }) => {
          Given("{string} is signed in", signedIn);
          When(
            "{string} bookmarks the first step of lab {number} of {string}",
            async (_ctx, _name: string, n: number, courseId: string) => {
              expect(
                await bookmarkService.toggle(
                  courseId,
                  firstStep(courseId, n).route,
                ),
              ).toBe(true);
            },
          );
          And("the home page loads the progress of {string}", loadsProgressOf);
          Then(
            "the bookmarks list the first step of lab {number} of {string} titled as lab {number}",
            (_ctx, n: number, courseId: string, titled: number) => {
              expect(bookmarksOnHome()).toMatchObject([
                {
                  courseId,
                  loRoute: firstStep(courseId, n).route,
                  title: lab(courseId, titled).title,
                },
              ]);
            },
          );
        },
      );
    },
  );

  Rule(
    "When a signed-in student removes a bookmark, the reader shall remove it from the student's home page in every session of that student.",
    ({ RuleScenario }) => {
      RuleScenario(
        "A removed bookmark is gone in a new session",
        ({ Given, And, When, Then }) => {
          Given("{string} is signed in", signedIn);
          And(
            "{string} has bookmarked labs 1 and 2 of {string}",
            async (_ctx, name: string, courseId: string) => {
              await bookmarkLab(_ctx, name, 1, courseId);
              await bookmarkLab(_ctx, name, 2, courseId);
            },
          );
          When(
            "{string} removes the bookmark on lab {number} of {string}",
            async (_ctx, _name: string, n: number, courseId: string) => {
              expect(
                bookmarkService.isBookmarked(courseId, lab(courseId, n).route),
              ).toBe(true);
              expect(
                await bookmarkService.toggle(courseId, lab(courseId, n).route),
              ).toBe(true);
            },
          );
          And(
            "{string} signs in again in another browser and the home page loads",
            async (_ctx, name: string) => {
              // A fresh browser: nothing in memory from the first session, only what the server kept.
              tutorsId.value = null;
              setReaderSession(null);
              await bookmarkService.load();
              expect(bookmarkService.bookmarks).toEqual([]);
              await signIn(githubUser(name));
              home = await loadHome();
            },
          );
          Then(
            "the bookmarks list only lab {number} of {string}",
            (_ctx, n: number, courseId: string) => {
              expect(bookmarksOnHome().map((b) => b.loRoute)).toEqual([
                lab(courseId, n).route,
              ]);
            },
          );
        },
      );
    },
  );

  Rule(
    "The reader shall store a bookmark under the GitHub login of the session with the title the course publishes, whatever student or title the request names.",
    ({ RuleScenario }) => {
      RuleScenario(
        "A bookmark request naming another student and title",
        ({ Given, When, Then, And }) => {
          Given("{string} is signed in", signedIn);
          When(
            "the browser asks to bookmark lab {number} of {string} naming the student {string} and the title {string}",
            async (
              _ctx,
              n: number,
              courseId: string,
              other: string,
              title: string,
            ) => {
              await askToBookmark(courseId, {
                loRoute: lab(courseId, n).route,
                login: other,
                studentId: other,
                title,
              });
              expect(response.status).toBe(204);
            },
          );
          Then(
            "{string} has a bookmark on lab {number} of {string} with the title the course gives it",
            (_ctx, name: string, n: number, courseId: string) => {
              expect(bookmarkRows(githubUser(name).login)).toMatchObject([
                {
                  course_id: courseId,
                  lo_route: lab(courseId, n).route,
                  title: lab(courseId, n).title,
                  lo_type: "lab",
                },
              ]);
            },
          );
          And("{string} has no bookmarks", (_ctx, name: string) => {
            expect(bookmarkRows(githubUser(name).login)).toEqual([]);
          });
        },
      );
    },
  );

  Rule(
    "If a request to bookmark names a learning object the course does not publish, then the reader shall answer 404 and store no bookmark.",
    ({ RuleScenario }) => {
      RuleScenario(
        "Bookmarking a route the course does not publish",
        ({ Given, When, Then, And }) => {
          Given("{string} is signed in", signedIn);
          When(
            "the browser asks to bookmark the route {string} of {string}",
            async (_ctx, loRoute: string, courseId: string) => {
              await askToBookmark(courseId, { loRoute });
            },
          );
          Then("the reader answers {number}", (_ctx, status: number) => {
            expect(response.status).toBe(status);
          });
          And("{string} has no bookmarks", (_ctx, name: string) => {
            expect(bookmarkRows(githubUser(name).login)).toEqual([]);
          });
        },
      );

      RuleScenario(
        "Bookmarking a course that is not published",
        ({ Given, When, Then, And }) => {
          Given("{string} is signed in", signedIn);
          When(
            "the browser asks to bookmark the route {string} of {string}",
            async (_ctx, loRoute: string, courseId: string) => {
              await askToBookmark(courseId, { loRoute });
            },
          );
          Then("the reader answers {number}", (_ctx, status: number) => {
            expect(response.status).toBe(status);
          });
          And("{string} has no bookmarks", (_ctx, name: string) => {
            expect(bookmarkRows(githubUser(name).login)).toEqual([]);
          });
        },
      );

      RuleScenario(
        "Bookmarking a route a course publishes outside the reader",
        ({ Given, When, Then, And }) => {
          Given("{string} is signed in", signedIn);
          And(
            "the course {string} publishes a note at the route {string}",
            (_ctx, courseId: string, route: string) => {
              serveCourseJson(courseId, {
                title: "Odd",
                properties: {},
                los: [{ type: "note", title: "Odd note", route, los: [] }],
              });
            },
          );
          When(
            "the browser asks to bookmark the route {string} of {string}",
            async (_ctx, loRoute: string, courseId: string) => {
              await askToBookmark(courseId, { loRoute });
            },
          );
          Then("the reader answers {number}", (_ctx, status: number) => {
            expect(response.status).toBe(status);
          });
          And("{string} has no bookmarks", (_ctx, name: string) => {
            expect(bookmarkRows(githubUser(name).login)).toEqual([]);
          });
        },
      );

      RuleScenario(
        "Bookmarking a nonexistent step beneath a published lab",
        ({ Given, When, Then, And }) => {
          Given("{string} is signed in", signedIn);
          When(
            "the browser asks to bookmark a nonexistent step of lab {number} of {string}",
            async (_ctx, n: number, courseId: string) => {
              await askToBookmark(courseId, {
                loRoute: lab(courseId, n).route + "/no-such-step",
              });
            },
          );
          Then("the reader answers {number}", (_ctx, status: number) => {
            expect(response.status).toBe(status);
          });
          And("{string} has no bookmarks", (_ctx, name: string) => {
            expect(bookmarkRows(githubUser(name).login)).toEqual([]);
          });
        },
      );
    },
  );
});
