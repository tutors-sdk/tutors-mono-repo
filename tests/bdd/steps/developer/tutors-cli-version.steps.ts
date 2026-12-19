import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";
import { EXCEPTION_LABEL, changedFiles, decide, publishedVersions, touchedInputs, type Verdict } from "../../../../tools/scripts/checks/tutors-cli-version.ts";
import { bundleInputs } from "../../../../src/apps/cli/npm/tutors/build.mjs";

const feature = await loadFeature("tests/bdd/features/developer/tutors-cli-version.feature");

type Step = { name?: string; run?: string; env?: Record<string, string> };
type Job = { if?: string; steps?: Step[]; permissions?: Record<string, string> };
type Workflow = { on: { pull_request: { types: string[] } }; jobs: Record<string, Job> };

const inputs = (await bundleInputs(REPO_ROOT)) as string[];
const generatorFile = inputs.find((path) => path.startsWith("src/course/generator/") && path.endsWith(".ts"))!;
const CHANGES: Record<string, string[]> = {
  "a generator file under src/course only": [generatorFile],
  "a reader page": ["src/apps/reader/src/routes/+page.svelte"]
};
const labelsOf = (text: string) => (text.trim() === "" ? [] : [text.trim()]);
const workflow = () => yaml.load(readFileSync(resolve(REPO_ROOT, ".github/workflows/tutors-cli-version.yml"), "utf8")) as Workflow;

describeFeature(feature, ({ Rule }) => {
  Rule(
    'If a pull request to main changes a file the tutors npm bundle compiles in, and its package.json names a version npm already has or one not above npm\'s latest, then tutors shall fail its tutors version check, unless it carries the label "tutors-cli: no publish".',
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenarioOutline("What the pull request changes decides what it needs", ({ Given, And, When, Then }, variables) => {
        let published: string[] = [];
        let changed: string[] = [];
        let verdict: Verdict | undefined;
        Given("npm has tutors {string} and {string}", (_ctx: unknown, a: string, b: string) => {
          published = [a, b];
        });
        And("a pull request that changes <change>", () => {
          changed = CHANGES[variables.change]!;
          expect(changed[0], variables.change).toBeDefined();
        });
        When('its version goes from "<base>" to "<head>" with the labels "<labels>"', () => {
          verdict = decide({
            touched: touchedInputs(changed, inputs, false),
            baseVersion: variables.base,
            headVersion: variables.head,
            published,
            labels: labelsOf(variables.labels)
          });
        });
        Then('the tutors version check says "<result>"', () => {
          expect(verdict!.result).toBe(variables.result);
          expect(verdict!.exitCode).toBe(variables.result === "needs-bump" ? 1 : 0);
          if (variables.result === "needs-bump") expect(verdict!.message).toContain(EXCEPTION_LABEL.split(":")[0]);
        });
      });
      RuleScenario("The bundle's own input graph, not a directory, says what ships", ({ Given, Then, And }) => {
        Given("the tutors npm bundle's input files", () => expect(inputs.length).toBeGreaterThan(10));
        Then("they include the generator libraries under {string} and the program under {string}", (_ctx: unknown, course: string, cli: string) => {
          expect(inputs.some((path) => path.startsWith(`${course}/generator/`))).toBe(true);
          expect(inputs).toContain(`${cli}/src/run.ts`);
          expect(inputs.every((path) => !path.includes("node_modules"))).toBe(true);
        });
        And("they include no reader file under {string}", (_ctx: unknown, reader: string) => {
          expect(inputs.filter((path) => path.startsWith(reader))).toEqual([]);
        });
        And("a file moved without a change is not a change", () => {
          const status = [`R100\tsrc/old/${generatorFile}\t${generatorFile}`, `R087\tsrc/old/run.ts\tsrc/apps/cli/src/run.ts`, "M\tREADME.md"].join("\n");
          expect(changedFiles(status)).toEqual(["src/apps/cli/src/run.ts", "README.md"]);
        });
      });
    }
  );

  Rule(
    "If npm cannot be read while the tutors program changed, then tutors shall report the registry failure, as a result apart from a pass and from a needed bump.",
    ({ RuleScenario }) => {
      RuleScenario("The registry fails", ({ Given, When, Then, And }) => {
        let changed: string[] = [];
        let read: string[] | { error: string } = [];
        Given("a pull request that changes a generator file under src/course only", () => {
          changed = [generatorFile];
        });
        When("npm answers with {string}", async (_ctx: unknown, answer: string) => {
          const status = Number(answer.split(" ")[1]);
          read = await publishedVersions((async () => new Response("unavailable", { status })) as unknown as typeof fetch);
        });
        Then("the tutors version check says {string} with exit code {int}", (_ctx: unknown, result: string, code: number) => {
          expect(read).toEqual({ error: expect.stringContaining("HTTP 503") });
          const verdict = decide({ touched: touchedInputs(changed, inputs, false), headVersion: "5.4.0", baseVersion: "5.4.0", published: read, labels: [] });
          expect(verdict).toMatchObject({ result, exitCode: code });
          expect(verdict.message).toContain("npm could not be read");
        });
        And("reading npm through a fetch that throws gives an error, not a version list", async () => {
          const thrown = await publishedVersions((async () => {
            throw new Error("getaddrinfo ENOTFOUND registry.npmjs.org");
          }) as unknown as typeof fetch);
          expect(Array.isArray(thrown)).toBe(false);
          expect(thrown).toEqual({ error: "getaddrinfo ENOTFOUND registry.npmjs.org" });
        });
      });
    }
  );

  Rule("When a label is added to or removed from a pull request to main, tutors shall run its tutors version check again with the pull request's labels.", ({ RuleScenario }) => {
    RuleScenario("The workflow reruns on labels and reads them through env", ({ Given, Then, And }) => {
      let wf: Workflow | undefined;
      Given("the tutors version workflow", () => {
        wf = workflow();
      });
      Then("it runs on {string} and {string} as well as on pushes", (_ctx: unknown, a: string, b: string) => {
        expect(wf!.on.pull_request.types).toEqual(expect.arrayContaining(["opened", "synchronize", "reopened", a, b]));
      });
      And("its jobs read the labels only through the LABELS environment variable, with contents read and nothing else", () => {
        for (const job of Object.values(wf!.jobs)) {
          expect(job.permissions).toEqual({ contents: "read" });
          const check = job.steps!.find((s) => s.run?.includes("tutors-cli-version.ts"))!;
          expect(check.env?.LABELS).toBe("${{ toJSON(github.event.pull_request.labels.*.name) }}");
          for (const step of job.steps!) if (step.run) expect(step.run).not.toContain("${{");
        }
      });
    });
  });

  Rule(
    'When the release pull request changes, tutors shall check every file the tutors npm bundle compiles in that changed since the last release\'s tag against npm, failing a version npm already has unless the release pull request carries the label "tutors-cli: no publish".',
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenario("The release pull request is checked from the last release, not from main", ({ Given, Then, And }) => {
        let wf: Workflow | undefined;
        Given("the tutors version workflow", () => {
          wf = workflow();
        });
        Then("its release job runs only on this repository's {string}", (_ctx: unknown, branch: string) => {
          expect(wf!.jobs.release!.if).toBe(`github.head_ref == '${branch}' && github.event.pull_request.head.repo.full_name == github.repository`);
        });
        And("it diffs from the tag of the version main's release-please manifest records", () => {
          const run = wf!.jobs.release!.steps!.at(-1)!.run!;
          expect(run).toContain('git show "$BASE_SHA:.github/release-please/manifest.json"');
          expect(run).toContain('--mode release --base "$last"');
        });
        And("its pull request job does not run on the release pull request", () => {
          expect(wf!.jobs.pr!.if).toBe(
            "${{ !(github.head_ref == 'release-please--branches--main--components--tutors' && github.event.pull_request.head.repo.full_name == github.repository) }}"
          );
          expect(wf!.jobs.pr!.steps!.at(-1)!.run).toContain("--mode pr");
        });
      });
      RuleScenarioOutline("Changes since the last release need an unpublished version or a recorded skip", ({ Given, When, Then }, variables) => {
        let published: string[] = [];
        let verdict: Verdict | undefined;
        Given("npm has tutors {string} and {string}", (_ctx: unknown, a: string, b: string) => {
          published = [a, b];
        });
        When('the release pull request ships changed program files at "<head>" with the labels "<labels>"', () => {
          verdict = decide({ touched: touchedInputs([generatorFile], inputs, false), headVersion: variables.head, published, labels: labelsOf(variables.labels) });
        });
        Then('the tutors version check says "<result>"', () => {
          expect(verdict!.result).toBe(variables.result);
        });
      });
    }
  );
});
