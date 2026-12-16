import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { isProductSource, lineTies, PORTABILITY_BASELINE, portabilityTies } from "../../../../tools/scripts/checks/portability.ts";
import { ratchet, type RatchetResult } from "../../../../tools/scripts/checks/lib/ratchet.ts";
import { REPO_ROOT, readBaseline, readText } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/developer/vendor-portability.feature");

describeFeature(feature, ({ Rule }) => {
  let baseline: string[] = [];
  let ties: string[] = [];
  const outcome = (): RatchetResult => ratchet(ties, baseline);
  const addFile = (path: string, text: string) => {
    if (isProductSource(path)) ties.push(...lineTies(path, text));
  };

  const givenEmptyBaseline = (Given: (title: string, fn: () => void) => void) =>
    Given("a portability baseline that lists no ties", () => {
      baseline = [];
      ties = [];
    });

  Rule(
    "If product code holds a Netlify, Supabase or tutors.dev tie that the portability baseline does not list, then tutors shall fail the portability check and name the tie's kind and file.",
    ({ RuleScenario }) => {
      RuleScenario("A new netlify.app literal fails the check", ({ Given, When, Then }) => {
        givenEmptyBaseline(Given);
        When("the product file {string} reads a course from {string}", (_ctx, path: string, url: string) => {
          addFile(path, `export const load = () => fetch("${url}");\n`);
        });
        Then("the portability check shall report the new tie {string}", (_ctx, tie: string) => {
          expect(outcome().added).toEqual([tie]);
        });
      });

      RuleScenario("Ties in tests and comments are not product code", ({ Given, When, And, Then }) => {
        givenEmptyBaseline(Given);
        When("the test file {string} reads a course from {string}", (_ctx, path: string, url: string) => {
          addFile(path, `fetch("${url}");\n`);
        });
        And("the product file {string} names {string} only in a comment", (_ctx, path: string, url: string) => {
          addFile(path, `// Courses used to live at ${url}\n/*\n * and ${url}\n */\nexport const x = 1;\n`);
        });
        Then("the portability check shall pass", () => {
          expect(outcome()).toEqual({ added: [], stale: [] });
        });
      });

      RuleScenario("The repository matches its baseline and CI runs the check", ({ Given, Then, And }) => {
        Given("the repository's product code", () => {
          ties = portabilityTies();
          baseline = readBaseline(resolve(REPO_ROOT, PORTABILITY_BASELINE));
        });
        Then("every vendor tie in it shall be listed in the portability baseline", () => {
          expect(ties.length).toBeGreaterThan(0);
          expect(outcome()).toEqual({ added: [], stale: [] });
        });
        And("the ties shall include {string} from a nested workspace package", (_ctx, tie: string) => {
          expect(ties).toContain(tie);
        });
        And("the CI workflow shall run {string}", (_ctx, command: string) => {
          const jobs = (yaml.load(readText(resolve(REPO_ROOT, ".github/workflows/ci.yml"))) as { jobs: Record<string, { steps?: { run?: string }[] }> }).jobs;
          const runs = Object.values(jobs).flatMap((job) => (job.steps ?? []).map((step) => step.run?.trim()));
          expect(runs).toContain(command);
        });
      });
    }
  );

  Rule(
    "If a tie that the portability baseline lists no longer occurs in product code, then tutors shall fail the portability check until the tie's line is deleted from the baseline.",
    ({ RuleScenario }) => {
      RuleScenario("A removed tie must be deleted from the baseline", ({ Given, When, Then }) => {
        Given("a portability baseline that lists {string} and {string}", (_ctx, first: string, second: string) => {
          baseline = [first, second];
          ties = [];
        });
        When("the product file {string} reads a course from {string}", (_ctx, path: string, url: string) => {
          addFile(path, `export const load = () => fetch("${url}");\n`);
        });
        Then("the portability check shall report the stale tie {string}", (_ctx, tie: string) => {
          expect(outcome()).toEqual({ added: [], stale: [tie] });
        });
      });
    }
  );
});
