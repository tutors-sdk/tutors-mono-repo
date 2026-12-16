import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { expect, vi } from "vitest";
import { applyMigrations, legacyDatabase, repoMigrations } from "../../../../tools/scripts/checks/data-schema.ts";

const feature = await loadFeature("tests/bdd/features/developer/live-watcher-cap.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

describeFeature(feature, ({ Rule, AfterEachScenario }) => {
  let db: PGlite;

  const migrated = async () => {
    db = await legacyDatabase();
    await applyMigrations(db, repoMigrations());
  };
  const report = async (topic: string, watcher: string) => {
    await db.query("SELECT public.realtime_watch($1, $2)", [topic, watcher]);
  };
  const reportMany = async (_ctx: unknown, count: number, topic: string) => {
    for (let i = 1; i <= count; i++) await report(topic, `live-tab-${i}`);
  };
  const recorded = async (_ctx: unknown, count: number, topic: string) => {
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.realtime_watchers WHERE topic = $1", [topic]);
    expect(rows[0].n).toBe(count);
  };

  AfterEachScenario(async () => {
    await db?.close();
  });

  Rule(
    "Tutors shall count at most the configured number of Live watchers of a feed, 50 unless an operator sets another, toward the cost of publishing to that feed.",
    ({ RuleScenario }) => {
      RuleScenario("Watchers beyond the cap are not counted", ({ Given, When, Then, And }) => {
        Given("a database with every migration applied", migrated);
        When("{number} different watchers report watching the feed of {string}", reportMany);
        Then("{number} watchers of {string} are recorded", recorded);
        And("a publish to {string} is charged {number} messages", async (_ctx, topic: string, cost: number) => {
          const before = await db.query<{ sent: number }>("SELECT COALESCE(sum(sent), 0)::int AS sent FROM public.realtime_budget");
          await db.query("SELECT public.realtime_claim_live_publish($1)", [topic]);
          const after = await db.query<{ sent: number }>("SELECT COALESCE(sum(sent), 0)::int AS sent FROM public.realtime_budget");
          expect(after.rows[0].sent - before.rows[0].sent).toBe(cost);
        });
      });

      RuleScenario("A counted watcher keeps refreshing at the cap", ({ Given, When, Then, And }) => {
        Given("a database with every migration applied", migrated);
        And("{number} different watchers report watching the feed of {string}", async (ctx, count: number, topic: string) => {
          await reportMany(ctx, count, topic);
          await db.query("UPDATE public.realtime_watchers SET seen_at = now() - interval '30 seconds' WHERE topic = $1", [topic]);
        });
        When("the first of them reports again", () => report("web-dev-101", "live-tab-1"));
        Then("{number} watchers of {string} are recorded", recorded);
        And("the first watcher of {string} was seen just now", async (_ctx, topic: string) => {
          const { rows } = await db.query<{ fresh: boolean }>(
            "SELECT seen_at > now() - interval '5 seconds' AS fresh FROM public.realtime_watchers WHERE topic = $1 AND watcher = 'live-tab-1'",
            [topic]
          );
          expect(rows[0].fresh).toBe(true);
        });
      });

      RuleScenario("An operator raises the cap", ({ Given, When, Then, And }) => {
        Given("a database with every migration applied", migrated);
        And("an operator sets the cap to {number} watchers", (_ctx, cap: number) => db.query("UPDATE public.realtime_settings SET max_watchers_per_topic = $1", [cap]));
        When("{number} different watchers report watching the feed of {string}", reportMany);
        Then("{number} watchers of {string} are recorded", recorded);
      });
    }
  );
});
