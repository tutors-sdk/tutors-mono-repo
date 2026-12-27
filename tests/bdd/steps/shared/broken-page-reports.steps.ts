import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { expect, vi } from "vitest";

vi.mock("../../../../src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => (await import("../../support/supabase-recorder.ts")).publicEnv);
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);
vi.mock("$app/env", () => ({ browser: false, building: false }));

import { authorization } from "../../../../src/apps/reader/src/lib/server/api/access.ts";
import { brokenPageLimit } from "../../../../src/apps/reader/src/lib/server/api/rate-limit.ts";
import { applyMigrations, legacyDatabase, repoMigrations } from "../../../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";
import { installReaderFetch, readerRequest, resetReaderApi, serveCourseJson, setReaderSession } from "../../support/reader-api.ts";
import { recorder } from "../../support/supabase-recorder.ts";

const feature = await loadFeature("tests/bdd/features/shared/broken-page-reports.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

describeFeature(feature, ({ Background, Rule }) => {
  let response: Response;
  let course: string;

  const as = (login: string) => setReaderSession(login === "nobody" ? null : { login, name: login, email: `${login}@example.com`, image: "", share: "true" } as never);
  const report = async (login: string, route: string, from: string | null, id = course) => {
    as(login);
    response = await readerRequest("POST", `/api/courses/${id}/broken-links`, { route, from });
  };
  const pages = (id: string) => recorder.rows("broken_page_reports").filter((row) => row.course_id === id);
  const answers = (_ctx: unknown, status: number) => expect(response.status).toBe(status);
  const hasReported = (_ctx: unknown, login: string, route: string) => report(login, route, null);
  const pageCount = (_ctx: unknown, id: string, count: number) => expect(pages(id)).toHaveLength(count);
  const list = async (login: string, id: string) => {
    as(login);
    response = await readerRequest("GET", `/api/courses/${id}/broken-links`);
  };
  const remove = async (login: string, route: string) => {
    as(login);
    response = await readerRequest("DELETE", `/api/courses/${course}/broken-links`, { route });
  };

  Background(({ Given }) => {
    let served = 0;
    Given("{string} is published with {string} as its educator", (_ctx, id: string, educator: string) => {
      recorder.reset();
      resetReaderApi();
      installReaderFetch();
      brokenPageLimit.reset();
      // The authorization module keeps a course it has read for five minutes; each scenario publishes its own.
      vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T12:00:00Z") + ++served * 3_600_000 });
      course = id;
      serveCourseJson(id, { title: "PF1", enrollment: { educators: [educator] } });
      expect(authorization()).toBeDefined();
    });
  });

  Rule(
    "When a signed-in student notifies the lecturer of a broken page, the data API shall save its address, the page that linked to it and when it was reported, without saying who reported it.",
    ({ RuleScenario }) => {
      RuleScenario("Two students report the same page", ({ When, And, Then }) => {
        When("{string} reports {string} reached from {string}", (_ctx, login: string, route: string, from: string) => report(login, route, from));
        And("{string} reports {string} reached from {string}", (_ctx, login: string, route: string, from: string) => report(login, route, from));
        Then("the reader answers {number}", answers);
        And("{string} shall have 1 broken page, {string}, linked from {string} and reported {number} times", (_ctx, id: string, route: string, from: string, times: number) => {
          expect(pages(id)).toEqual([
            { course_id: id, route, from_route: from, reports: times, first_reported_at: expect.any(String), last_reported_at: expect.any(String) }
          ]);
        });
        And("nothing stored shall name {string} or {string}", (_ctx, first: string, second: string) => {
          const sent = JSON.stringify([recorder.rpcCalls, recorder.tableCalls, pages(course)]);
          expect(sent).not.toContain(first);
          expect(sent).not.toContain(second);
        });
      });
    }
  );

  Rule("If a broken page report comes from someone the course does not admit, or is malformed, then the data API shall refuse it without writing to the database.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("A report that is refused", ({ Given, When, Then, And }, variables) => {
      Given("<course>", () => {
        if (variables.course.includes("only")) serveCourseJson(course, { properties: { auth: 1 }, enrollment: { educators: ["lecturer"], whitelist: ["alice"] } });
      });
      When('"<login>" reports "<address>" for "<id>"', () => report(variables.login, variables.address, null, variables.id));
      Then("the reader answers <status>", () => expect(response.status).toBe(Number(variables.status)));
      And("no broken page shall have been saved", () => {
        expect(recorder.rpcCalls).toEqual([]);
        expect(recorder.tableCalls).toEqual([]);
      });
    });
  });

  Rule("If a student sends more than ten broken page reports in a minute, then the data API shall refuse the rest with 429 and say when to try again.", ({ RuleScenario }) => {
    RuleScenario("The eleventh report in a minute", ({ When, Then, And }) => {
      When("{string} reports {number} different pages", async (_ctx, login: string, count: number) => {
        for (let page = 1; page <= count; page++) await report(login, `/note/${course}/page-${page}`, null);
      });
      Then("the reader answers {number}", answers);
      And("the answer shall say how many seconds to wait", () => expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0));
      And("{string} shall have {number} broken pages", pageCount);
    });
  });

  Rule("If someone who is not an educator of the course asks to list or remove its broken pages, then the data API shall refuse and leave the list unchanged.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("A student cannot read or change the list", ({ Given, When, Then, And }, variables) => {
      Given("{string} has reported {string}", hasReported);
      When('"<login>" asks to <action> the broken pages of {string}', (_ctx, id: string) =>
        variables.action === "list" ? list(variables.login, id) : remove(variables.login, String(pages(id)[0].route))
      );
      Then("the reader answers <status>", () => expect(response.status).toBe(Number(variables.status)));
      And("{string} shall have {number} broken pages", pageCount);
    });
  });

  Rule("When an educator marks a broken page as fixed, the data API shall remove it from the course's list and leave the course's other broken pages in it.", ({ RuleScenario }) => {
    RuleScenario("One of two is fixed", ({ Given, And, When, Then }) => {
      Given("{string} has reported {string}", hasReported);
      And("{string} has reported {string}", hasReported);
      When("{string} marks {string} as fixed", async (_ctx, login: string, route: string) => {
        await remove(login, route);
        expect(response.status).toBe(204);
      });
      And("{string} asks to list the broken pages of {string}", (_ctx, login: string, id: string) => list(login, id));
      Then("the answer shall list only {string}", async (_ctx, route: string) => {
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(await response.json()).toEqual({
          brokenPages: [{ route, from: null, reports: 1, firstReportedAt: expect.any(String), lastReportedAt: expect.any(String) }]
        });
      });
    });
  });

  Rule(
    "Tutors shall keep at most 200 broken pages for a course, count repeated reports of a page in one row, and let nobody holding the public key read or write them.",
    ({ RuleScenario }) => {
      RuleScenario("The list fills up", ({ Given, When, Then, And }) => {
        let db: PGlite;
        let last: boolean;
        const reportToDb = async (id: string, route: string) =>
          (await db.query<{ saved: boolean }>("SELECT public.report_broken_page($1, $2, NULL) AS saved", [id, route])).rows[0].saved;
        Given("a database with every migration applied", async () => {
          vi.useRealTimers();
          db = await legacyDatabase(undefined, { seeded: true });
          await db.exec(readText("tests/data/anon-access/supabase-defaults.sql"));
          await applyMigrations(db, repoMigrations());
        });
        When("{number} different pages of {string} are reported to the database", async (_ctx, count: number, id: string) => {
          for (let page = 1; page <= count; page++) last = await reportToDb(id, `/note/${id}/page-${page}`);
        });
        Then("the database shall hold {number} broken pages for {string} and have refused the last", async (_ctx, count: number, id: string) => {
          expect(last).toBe(false);
          const { rows } = await db.query<{ held: number }>("SELECT count(*)::int AS held FROM public.broken_page_reports WHERE course_id = $1", [id]);
          expect(rows[0].held).toBe(count);
        });
        And("a page already in the list can still be reported again", async () => {
          expect(await reportToDb("pf1", "/note/pf1/page-1")).toBe(true);
          const { rows } = await db.query<{ reports: number }>("SELECT reports FROM public.broken_page_reports WHERE route = '/note/pf1/page-1'");
          expect(rows).toEqual([{ reports: 2 }]);
        });
        And("another course's page can still be reported", async () => expect(await reportToDb("pf2", "/note/pf2/page-1")).toBe(true));
        And("neither anon nor authenticated can read or report broken pages", async () => {
          for (const role of ["anon", "authenticated"]) {
            await db.exec(`BEGIN; SET LOCAL ROLE ${role}`);
            expect((await db.query("SELECT * FROM public.broken_page_reports")).rows, role).toEqual([]);
            await expect(reportToDb("pf3", "/note/pf3/page-1"), role).rejects.toThrow(/row-level security/);
            await db.exec("ROLLBACK");
          }
          await db.close();
        });
      });
    }
  );
});
