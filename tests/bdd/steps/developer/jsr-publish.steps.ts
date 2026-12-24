import { readFileSync } from "node:fs";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { forwardersAt, publishPlan } from "../../../../tools/scripts/release/jsr-publish.mjs";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/developer/jsr-publish.feature");

type Forwarder = { path: string; name: string; version: string; forwardsTo: string[] };

/** The text of one job in a workflow: from its `  <name>:` line to the next job at the same indent. */
const job = (text: string, name: string) => {
  const start = text.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const next = text.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? text.slice(start) : text.slice(start, start + 1 + next);
};

describeFeature(feature, ({ Rule }) => {
  let forwarders: Forwarder[] = [];
  let missing = new Set<string>();
  let plan: Forwarder[] = [];
  let workflow = "";

  const given = () => {
    forwarders = forwardersAt(REPO_ROOT);
  };
  const planned = async () => {
    plan = await publishPlan(forwarders, async (name: string, version: string) => !missing.has(`${name}@${version}`));
  };

  Rule(
    "When a Tutors release is published and the repository enables publishing to JSR, tutors shall publish to JSR, after the tutors npm package, each forwarding package whose version JSR does not serve.",
    ({ RuleScenario }) => {
      RuleScenario("Only the versions JSR lacks are published", ({ Given, And, When, Then }) => {
        Given("the forwarding packages in the repository", given);
        And("JSR serves every version except {string} and {string}", (_ctx, first: string, second: string) => {
          missing = new Set([first, second]);
          for (const spec of missing) expect(forwarders.map((f) => `${f.name}@${f.version}`)).toContain(spec);
        });
        When("the publish is planned", planned);
        Then("the plan is {string}", (_ctx, paths: string) => expect(plan.map((f) => f.path).join(", ")).toBe(paths));
      });
      RuleScenario("Nothing is published when JSR has every version", ({ Given, And, When, Then }) => {
        Given("the forwarding packages in the repository", given);
        And("JSR serves every version", () => {
          missing = new Set();
        });
        When("the publish is planned", planned);
        Then("the plan is empty", () => expect(plan).toEqual([]));
      });
      RuleScenario("The forwarding packages are published after the npm package", ({ Given, Then, And }) => {
        Given("the npm publish workflow", () => {
          workflow = readFileSync(".github/workflows/npm-publish.yml", "utf8");
        });
        Then("its JSR job needs the npm job", () => {
          const jsr = job(workflow, "jsr-forward");
          expect(jsr).toMatch(/\n {4}needs: publish\n/);
          expect(jsr).toContain("node tools/scripts/release/jsr-publish.mjs plan");
          expect(jsr).toMatch(/deno publish --dry-run && deno publish/);
          expect(jsr).toMatch(/id-token: write/);
        });
        And("the JSR job is the only place the repository sets up Deno", () => {
          expect(job(workflow, "publish")).not.toContain("setup-deno");
          expect(job(workflow, "jsr-forward")).toContain("denoland/setup-deno");
        });
      });
      RuleScenario("Nothing reaches JSR until the repository enables it", ({ Given, Then, And }) => {
        Given("the npm publish workflow", () => {
          workflow = readFileSync(".github/workflows/npm-publish.yml", "utf8");
        });
        Then("its JSR job runs only when PUBLISH_JSR_FORWARDERS is {string}", (_ctx, value: string) => {
          expect(job(workflow, "jsr-forward")).toMatch(new RegExp(`\\n {4}if: vars\\.PUBLISH_JSR_FORWARDERS == '${value}'\\n`));
        });
        And("the npm job does not wait on that variable", () => {
          // Its own `if:` guards the release tag; none of its conditions may name the JSR variable, so holding
          // the forwarders back never stops the npm package from publishing.
          for (const line of job(workflow, "publish").split("\n")) {
            if (/^\s*if:/.test(line)) expect(line).not.toContain("PUBLISH_JSR_FORWARDERS");
          }
        });
      });
    }
  );

  Rule(
    "Tutors shall keep each JSR name an existing course's build command uses as a forwarding package that runs the same command of the tutors npm package, at the version npm publishes.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      let forwarder: Forwarder | undefined;
      let source = "";
      const theForwarder = (_ctx: unknown, name: string) => {
        forwarder = forwardersAt(REPO_ROOT).find((f: Forwarder) => f.name === name);
        expect(forwarder, name).toBeDefined();
        source = readFileSync(`${REPO_ROOT}/${forwarder!.path}/mod.ts`, "utf8");
      };
      RuleScenarioOutline("Each JSR name runs its tutors command", ({ Given, Then, And }, variables) => {
        Given("the forwarding package {string}", () => theForwarder(undefined, variables.name));
        Then("it imports only the tutors npm package, at that package's version", () => {
          const { version } = JSON.parse(readFileSync("src/apps/cli/npm/tutors/package.json", "utf8")) as { version: string };
          expect(forwarder!.forwardsTo).toEqual([`npm:tutors@^${version}`]);
          expect(forwarder!.version).toBe(version);
        });
        And("it runs the tutors command {string}", () => {
          expect(source).toContain(`"${variables.command}", ...Deno.args`);
        });
      });
      RuleScenario("tutors-create keeps its subcommands", ({ Given, Then }) => {
        Given("the forwarding package {string}", theForwarder);
        Then("{string}, {string} and {string} pass through to the tutors command of the same name", (_ctx: unknown, ...names: string[]) => {
          for (const name of names) expect(source).toContain(`first === "${name}"`);
          expect(source).toMatch(/\? Deno\.args :/);
        });
      });
    }
  );
});
