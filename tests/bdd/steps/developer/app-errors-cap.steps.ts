import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { expect, vi } from "vitest";
import { applyMigrations, legacyDatabase, repoMigrations } from "../../../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/developer/app-errors-cap.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

const ORDINARY = {
  app: "reader",
  message: "Failed to load the lab",
  context: { route: "/lab/[...labid]", status: 500 },
  url: "https://reader.example/lab/a/b",
  user_agent: "Mozilla/5.0",
  course_id: "web-dev-101",
  student_id: "ada"
};

async function database(): Promise<PGlite> {
  const db = await legacyDatabase(undefined, { seeded: true });
  await db.exec(readText("tests/data/anon-access/supabase-defaults.sql"));
  await applyMigrations(db, repoMigrations());
  await db.exec("DELETE FROM public.app_errors");
  return db;
}

async function asAnon(db: PGlite, run: () => Promise<unknown>): Promise<void> {
  await db.exec("SET ROLE anon");
  try {
    await run();
  } finally {
    await db.exec("RESET ROLE");
  }
}

describeFeature(feature, ({ Rule }) => {
  let db: PGlite;
  const opened = async () => {
    db = await database();
  };
  const report = (count: number, level: string, columns = "", values = "") =>
    asAnon(db, () => db.exec(`INSERT INTO public.app_errors (app, level, message${columns}) SELECT 'reader', '${level}', 'm' || n${values} FROM generate_series(1, ${count}) n`));
  const holds = async (_ctx: unknown, count: number) => {
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.app_errors WHERE level = 'error'");
    expect(rows[0].n).toBe(count);
    await db.close();
  };

  Rule("If 500 rows of a level were stored in app_errors in the last hour, then the data API shall drop the next report of that level without an error.", ({ RuleScenario }) => {
    RuleScenario("A flood of errors stops at the cap, in one request or many", ({ Given, When, And, Then }) => {
      Given("a database with every migration applied", opened);
      When("the anon key reports 700 errors in one request", () => report(700, "error"));
      And("the anon key reports 20 errors in one request", () => report(20, "error"));
      Then("app_errors holds {number} errors", holds);
    });

    RuleScenario("A flood of warnings leaves room for errors", ({ Given, When, And, Then }) => {
      Given("a database with every migration applied", opened);
      When("the anon key reports 700 warnings in one request", () => report(700, "warn"));
      And("the anon key reports 20 errors in one request", () => report(20, "error"));
      Then("app_errors holds {number} errors", holds);
    });

    RuleScenario("Backdated reports are counted too", ({ Given, When, Then }) => {
      Given("a database with every migration applied", opened);
      When("the anon key reports 700 errors dated last year", () => report(700, "error", ", created_at", ", now() - interval '1 year'"));
      Then("app_errors holds {number} errors", holds);
    });

    RuleScenario("Reports are stored again an hour later", ({ Given, When, And, Then }) => {
      Given("a database with every migration applied", opened);
      And("500 errors were stored 61 minutes ago", async () => {
        await db.exec("INSERT INTO public.app_errors (app, level, message, created_at) SELECT 'reader', 'error', 'm', now() - interval '61 minutes' FROM generate_series(1, 500)");
      });
      When("the anon key reports 20 errors in one request", () => report(20, "error"));
      Then("app_errors holds {number} errors", holds);
    });
  });

  Rule("When a browser reports an error, the data API shall store it with the time it arrived and with its long fields shortened.", ({ RuleScenario }) => {
    const store = (row: Record<string, unknown>) =>
      asAnon(db, () =>
        db.query(`INSERT INTO public.app_errors (level, ${Object.keys(row).join(", ")}) VALUES ('error', ${Object.keys(row).map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row))
      );

    RuleScenario("A huge report is cut down", ({ Given, When, Then }) => {
      Given("a database with every migration applied", opened);
      When("the anon key reports one error with a megabyte in every field, dated last year", () => {
        const huge = "x".repeat(1_000_000);
        const row = Object.fromEntries(Object.keys(ORDINARY).map((key) => [key, key === "context" ? { huge } : huge]));
        return store({ ...row, created_at: "2025-01-01T00:00:00Z" });
      });
      Then("the stored row is under {number} characters and dated today", async (_ctx: unknown, limit: number) => {
        const { rows } = await db.query<{ size: number; recent: boolean }>("SELECT length(e::text) AS size, created_at > now() - interval '1 hour' AS recent FROM public.app_errors e");
        expect(rows).toHaveLength(1);
        expect(rows[0].size).toBeLessThan(limit);
        expect(rows[0].recent).toBe(true);
        await db.close();
      });
    });

    RuleScenario("An ordinary report is stored as it was sent", ({ Given, When, Then }) => {
      Given("a database with every migration applied", opened);
      When("the anon key reports one ordinary error", () => store(ORDINARY));
      Then("the stored row has every field as it was sent", async () => {
        const { rows } = await db.query("SELECT app, message, context, url, user_agent, course_id, student_id FROM public.app_errors");
        expect(rows).toEqual([ORDINARY]);
        await db.close();
      });
    });
  });
});
