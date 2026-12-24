import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

// Only the databases, the published course fetch and the clock are replaced; the route, the lock store and the lock service are product code.
vi.mock("../../../../src/apps/reader/src/lib/server/supabase-service.ts", async () => {
  const { recorder } = await import("../../support/supabase-recorder.ts");
  return { serviceSupabase: () => recorder };
});
vi.mock("@tutors/community/utils/supabase-client", async () => ({ supabase: (await import("../../support/supabase-recorder.ts")).recorder }));
vi.mock("../../../../src/platform/runes/src/index.svelte.ts", () => import("../../support/runes-stub.ts"));

import { PUT } from "../../../../src/apps/reader/src/routes/api/courses/[courseid]/locks/+server.ts";
import { rbacService } from "../../../../src/platform/rbac/src/rbac-service.svelte.ts";
import { browserStorage, recorder } from "../../support/supabase-recorder.ts";
import type { Lo } from "@tutors/tutors-model-lib";

const feature = await loadFeature("tests/bdd/features/instructor/scheduled-release.feature");

describeFeature(feature, ({ Background, Rule, AfterAllScenarios }) => {
  let courseId: string;
  let fetchCourse: ReturnType<typeof vi.fn>;
  let failed: { status: number } | undefined;

  const put = (body: unknown) =>
    PUT({
      params: { courseid: courseId },
      locals: { actor: { login: "lecturer" } },
      fetch: fetchCourse,
      request: new Request("http://reader.test/", { method: "PUT", body: JSON.stringify(body) })
    } as never);

  const saved = (loRoute: string) => recorder.rows("tutors_content_locks").find((row) => row.lo_route === loRoute);
  const topic = (route: string) => ({ type: "topic", route }) as Lo;
  const holds = (loRoute: string, release_at: string | null) =>
    recorder.seed("tutors_content_locks", [{ course_id: courseId, lo_route: loRoute, locked: true, locked_by: "lecturer", release_at }]);
  const schedule = (_ctx: unknown, loRoute: string, releaseAt: string) => rbacService.scheduleRelease(loRoute, releaseAt);
  const lockByHand = (_ctx: unknown, loRoute: string) => rbacService.toggleContentLock(loRoute, true);
  const studentOpens = async () => {
    rbacService.clear();
    await rbacService.loadContentLocks(courseId);
  };
  const timeReaches = async (_ctx: unknown, at: string) => {
    await vi.advanceTimersByTimeAsync(Date.parse(at) - Date.now());
  };
  const isLocked = (_ctx: unknown, route: string) => expect(rbacService.isLoLocked(topic(route))).toBe(true);
  const isUnlocked = (_ctx: unknown, route: string) => expect(rbacService.isLoLocked(topic(route))).toBe(false);

  AfterAllScenarios(() => {
    rbacService.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  Background(({ Given, And }) => {
    Given("{string} publishes an enrollment with {string} as educator", (_ctx, id: string, educator: string) => {
      recorder.reset();
      failed = undefined;
      courseId = id;
      fetchCourse = vi.fn(async () => Response.json({ enrollment: { educators: [educator], whitelist: [], students: [] } }));
      vi.stubGlobal("window", {});
      vi.stubGlobal("localStorage", browserStorage());
      // The browser's lock requests reach the real PUT handler.
      vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
        try {
          return await put(JSON.parse(init.body));
        } catch (cause) {
          return new Response(null, { status: (cause as { status: number }).status });
        }
      });
      rbacService.clear();
      rbacService.loadRole(educator, id, { enrollment: { educators: [educator] } });
    });
    And("the time is {string}", (_ctx, at: string) => {
      vi.useFakeTimers({ now: new Date(at), toFake: ["Date", "setTimeout", "clearTimeout"] });
    });
  });

  Rule("When a course educator schedules a resource's release, the data API shall save the resource as locked with its release time in UTC.", ({ RuleScenario }) => {
    const databaseHolds = (_ctx: unknown, loRoute: string, releaseAt: string) =>
      expect(saved(loRoute)).toMatchObject({ course_id: "pf1", locked: true, locked_by: "lecturer", release_at: releaseAt });
    const showsRelease = (_ctx: unknown, loRoute: string, releaseAt: string) => {
      expect(rbacService.isLocked(loRoute)).toBe(true);
      expect(rbacService.releaseTime(loRoute)).toBe(releaseAt);
    };

    RuleScenario("Scheduling a topic locks it until the release time", ({ When, Then, And }) => {
      When("the educator schedules {string} for {string}", async (ctx, loRoute: string, at: string) => {
        expect(await schedule(ctx, loRoute, at)).toBe("saved");
      });
      Then("the database shall hold {string} as locked with release time {string}", databaseHolds);
      And("Educator Control shall show {string} as locked with release time {string}", showsRelease);
    });

    RuleScenario("Locking by hand clears the schedule", ({ Given, When, Then, And }) => {
      Given("the educator has scheduled {string} for {string}", async (ctx, loRoute: string, at: string) => {
        await schedule(ctx, loRoute, at);
      });
      When("the educator locks {string} by hand", async (ctx, loRoute: string) => {
        await lockByHand(ctx, loRoute);
      });
      Then("the database shall hold {string} as locked with no release time", (_ctx, loRoute: string) => {
        expect(saved(loRoute)).toMatchObject({ locked: true, release_at: null });
      });
      And("Educator Control shall show {string} as locked with no release time", (_ctx, loRoute: string) => {
        expect(rbacService.isLocked(loRoute)).toBe(true);
        expect(rbacService.releaseTime(loRoute)).toBeUndefined();
      });
    });

    RuleScenario("A schedule the server does not save is put back", ({ Given, When, Then }) => {
      Given("the database is unavailable", () => {
        recorder.tableErrors.set("tutors_content_locks", { message: "offline" });
      });
      When("the educator schedules {string} for {string}", async (ctx, loRoute: string, at: string) => {
        expect(await schedule(ctx, loRoute, at)).toBe("unsaved");
      });
      Then("Educator Control shall show {string} as unlocked with no release time", (_ctx, loRoute: string) => {
        expect(rbacService.isLocked(loRoute)).toBe(false);
        expect(rbacService.releaseTime(loRoute)).toBeUndefined();
      });
    });
  });

  Rule("If a release time is not a UTC date and time or comes with an unlock, then the data API shall refuse the change without writing to the database.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("A release time the server cannot keep is refused", ({ When, Then, And }, variables) => {
      When('{string} sends "<locked>" for {string} with release time "<release time>"', async (_ctx, _login: string, loRoute: string) => {
        try {
          await put({ loRoute, locked: variables.locked === "locked", releaseAt: variables["release time"] });
        } catch (cause) {
          failed = cause as { status: number };
        }
      });
      Then("the change shall fail with status {number}", (_ctx, status: number) => expect(failed).toMatchObject({ status }));
      And("no lock shall have been written", () => expect(recorder.upserts("tutors_content_locks")).toEqual([]));
    });
  });

  Rule("When a locked resource's release time arrives, the reader shall unlock the resource for students.", ({ RuleScenario }) => {
    const holdsWithRelease = (_ctx: unknown, loRoute: string, at: string) => holds(loRoute, at);

    RuleScenario("A course already open unlocks at the release time", ({ Given, When, Then }) => {
      Given("the database holds {string} as locked with release time {string}", holdsWithRelease);
      When("a student opens the course", studentOpens);
      Then("{string} shall be locked", isLocked);
      When("the time reaches {string}", timeReaches);
      Then("{string} shall still be locked", isLocked);
      When("the release time arrives at {string}", timeReaches);
      Then("{string} shall be unlocked", isUnlocked);
    });

    RuleScenario("A course opened after the release time shows the resource unlocked", ({ Given, When, Then }) => {
      Given("the database holds {string} as locked with release time {string}", holdsWithRelease);
      When("a student opens the course", studentOpens);
      Then("{string} shall be unlocked", isUnlocked);
    });

    RuleScenario("A lock with no release time stays locked", ({ Given, When, Then, And }) => {
      Given("the database holds {string} as locked with no release time", (_ctx, loRoute: string) => holds(loRoute, null));
      When("a student opens the course", studentOpens);
      And("the time reaches {string}", timeReaches);
      Then("{string} shall be locked", isLocked);
    });

    RuleScenario("A lock put back by hand after its release stays locked", ({ Given, When, Then, And }) => {
      Given("the database holds {string} as locked with release time {string}", holdsWithRelease);
      When("the educator locks {string} by hand", async (ctx, loRoute: string) => {
        await lockByHand(ctx, loRoute);
      });
      And("a student opens the course", studentOpens);
      Then("{string} shall be locked", isLocked);
    });
  });
});
