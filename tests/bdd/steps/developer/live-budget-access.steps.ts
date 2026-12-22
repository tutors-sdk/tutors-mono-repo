import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { expect, vi } from "vitest";
import { applyMigrations, legacyDatabase, repoMigrations, type Migration } from "../../../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/developer/live-budget-access.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

const NARROWING = "20261216000100_revoke_anon_live_budget_claim.sql";
const migrations = repoMigrations();
const narrowing = migrations.find((m) => m.file.endsWith(NARROWING)) as Migration;
const before = migrations.slice(0, migrations.indexOf(narrowing));

/** A database as the Supabase baseline, the legacy tables and Supabase's default grants leave it, then `applied`. */
async function database(applied: Migration[]): Promise<PGlite> {
  const db = await legacyDatabase(undefined, { seeded: true });
  await db.exec(readText("tests/data/anon-access/supabase-defaults.sql"));
  await applyMigrations(db, applied);
  return db;
}

/** Whether `role` may call `sql`, tried inside a transaction that is rolled back whatever happens. */
async function mayCall(db: PGlite, role: string, sql: string): Promise<boolean> {
  try {
    await db.exec("BEGIN");
    await db.exec(`SET LOCAL ROLE ${role}`);
    await db.exec(sql);
    return true;
  } catch (e) {
    if (/permission denied/i.test((e as Error).message)) return false;
    throw e;
  } finally {
    await db.exec("ROLLBACK");
  }
}

const CLAIM = "SELECT public.realtime_claim_live_publish('web-dev-101')";
const WATCH = "SELECT public.realtime_watch('web-dev-101', 'live-tab-1')";

describeFeature(feature, ({ Rule }) => {
  let db: PGlite;
  const claimableBy = (roles: string[], allowed: boolean) => async () => {
    for (const role of roles) expect(await mayCall(db, role, CLAIM), role).toBe(allowed);
  };

  Rule(
    "Tutors shall let service_role, and neither anon nor authenticated, call the Live budget claim, while the Live watcher report stays callable with the anon key.",
    ({ RuleScenario }) => {
      RuleScenario("The anon key can claim the budget before the migration and not after", ({ Given, When, Then, And }) => {
        Given("a database with every migration before the Live budget claim is narrowed", async () => {
          db = await database(before);
        });
        Then("anon and authenticated can call the Live budget claim", claimableBy(["anon", "authenticated"], true));
        When("the migration that narrows the Live budget claim is applied", () => applyMigrations(db, [narrowing]));
        Then("anon and authenticated cannot call the Live budget claim", claimableBy(["anon", "authenticated"], false));
        And("service_role can call the Live budget claim", claimableBy(["service_role"], true));
        And("anon can report a Live watcher", async () => {
          expect(await mayCall(db, "anon", WATCH)).toBe(true);
          await db.close();
        });
      });

      RuleScenario("The migration runs a second time without an error", ({ Given, When, Then, And }) => {
        Given("a database with every migration applied", async () => {
          db = await database(migrations);
        });
        When("the migration that narrows the Live budget claim is applied again", () => applyMigrations(db, [narrowing]));
        Then("anon and authenticated cannot call the Live budget claim", claimableBy(["anon", "authenticated"], false));
        And("service_role can call the Live budget claim", async () => {
          await claimableBy(["service_role"], true)();
          await db.close();
        });
      });
    }
  );
});
