import { createRequire } from "node:module";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { expect, vi } from "vitest";

vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => (await import("../../support/supabase-recorder.ts")).publicEnv);
vi.mock("$app/env", () => ({ browser: true, goto: vi.fn() }));
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);

import { ALL_COURSES_CHANNEL, freshBrowser } from "../../support/connect.ts";
import { recorder, settle } from "../../support/supabase-recorder.ts";
import { topics } from "../../../../src/services/community/realtime/src/index.ts";
import { supabaseRealtimeAdapter } from "../../../../src/services/community/realtime-supabase/src/index.ts";
import { liveService } from "../../../../src/services/community/src/services/live.svelte.ts";
import { applyMigrations, legacyDatabase, repoMigrations } from "../../../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";

type Client = Parameters<typeof supabaseRealtimeAdapter>[0];

/** The client library as the community package installs it: the repository's root does not depend on it. */
const clientLibrary = createRequire(new URL("../../../../src/services/community/package.json", import.meta.url)).resolve("@supabase/supabase-js");

const feature = await loadFeature("tests/bdd/features/live/live-topics-receive-only.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

/** What Supabase answers when a client of `role` asks to receive or send on a private channel. */
async function brokerAnswer(db: PGlite, role: string, topic: string, ask: "receive" | "send"): Promise<"allowed" | "refused"> {
  await db.exec("BEGIN");
  try {
    await db.query("INSERT INTO realtime.messages (topic, extension) VALUES ($1, 'broadcast')", [topic]);
    await db.query("SELECT set_config('realtime.topic', $1, true)", [topic]);
    await db.exec(`SET LOCAL ROLE ${role}`);
    if (ask === "send") {
      await db.query("INSERT INTO realtime.messages (topic, extension) VALUES ($1, 'broadcast')", [topic]);
      return "allowed";
    }
    const { rows } = await db.query("SELECT 1 FROM realtime.messages WHERE topic = $1 AND extension = 'broadcast'", [topic]);
    return rows.length > 0 ? "allowed" : "refused";
  } catch (e) {
    if (/row-level security/i.test((e as Error).message)) return "refused";
    throw e;
  } finally {
    await db.exec("ROLLBACK");
  }
}

describeFeature(feature, ({ Rule }) => {
  Rule("The data API shall let the public key receive on Tutors Live's topics and refuse what it sends there.", ({ RuleScenarioOutline }) => {
    let db: PGlite;
    RuleScenarioOutline("The public key on a topic", ({ Given, Then }, { role, topic, receive, send }) => {
      Given("a database with every migration applied", async () => {
        db = await legacyDatabase(undefined, { seeded: true });
        await db.exec(readText("tests/data/anon-access/supabase-defaults.sql"));
        await applyMigrations(db, repoMigrations());
      });
      Then('as <role> receiving on "<topic>" is <receive> and sending is <send>', async () => {
        const answers = [await brokerAnswer(db, role, topic, "receive"), await brokerAnswer(db, role, topic, "send")];
        await db.close();
        expect(answers).toEqual([receive, send]);
      });
    });
  });

  Rule("If an event is broadcast on a Tutors Live topic by anyone but the reader's server, then the live dashboard shall show nothing of it.", ({ RuleScenario }) => {
    RuleScenario("A forged event on the public channel of the same name", ({ Given, When, Then }) => {
      Given("Tutors Live is showing the platform feed", async () => {
        freshBrowser();
        await liveService.startGlobalPresenceService();
        await settle();
      });
      When("a forged activity event naming {string} is broadcast on the public channel of that topic", async (_ctx, name: string) => {
        const payload = { courseId: "web-dev-101", title: "Lab 1", type: "lab", loRoute: "/lab/web-dev-101/lab-1", user: { id: name, fullName: name, avatar: "" } };
        recorder.relay(ALL_COURSES_CHANNEL, { type: "broadcast", event: "lo-event", payload }, undefined, false);
        await settle();
      });
      Then("Tutors Live lists nobody", () => {
        expect(liveService.studentsOnline.value).toEqual([]);
      });
    });

    RuleScenario("Publishing and joining both ask for a private channel", ({ Given, When, Then }) => {
      const requests: string[] = [];
      let client: Client;
      Given("the Supabase client the apps use", async () => {
        const { createClient } = await vi.importActual<{ createClient: (url: string, key: string, options: { global: { fetch: typeof fetch } }) => Client }>(clientLibrary);
        client = createClient("http://127.0.0.1:9", "public-key", {
          global: {
            fetch: async (input) => {
              requests.push(input instanceof Request ? input.url : input.toString());
              return new Response(null, { status: 202 });
            }
          }
        });
      });
      When("it publishes an event and joins a topic", async () => {
        const adapter = supabaseRealtimeAdapter(client);
        await adapter.publish(topics.platformActivity(), "lo-event", {});
        adapter.join(topics.courseActivity("web-dev-101"), { self: false }, () => {}, () => {});
      });
      Then("the publish request and the join both say private", async () => {
        const joined = client.getChannels().find((channel) => channel.topic === "realtime:web-dev-101");
        expect(requests.map((url) => new URL(url).searchParams.get("private"))).toEqual(["true"]);
        expect(joined?.params.config.private).toBe(true);
        await client.realtime.disconnect();
      });
    });
  });
});
