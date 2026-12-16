import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { TYPES, checkTitle } from "../../../../tools/scripts/checks/pr-title.ts";
import { releasedVersions } from "../../../../tools/scripts/checks/migrations.ts";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";
import { stampChangelog, type Stamp } from "../../../../tools/scripts/release-changelog-stamp.ts";
import { pullRequestOf } from "../../../../tools/scripts/release-changelog.ts";

const feature = await loadFeature("tests/bdd/features/developer/release-please.feature");

type Step = { name?: string; uses?: string; run?: string; if?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Job = { if?: string; needs?: string | string[]; steps?: Step[]; permissions?: Record<string, string>; outputs?: Record<string, string> };
type Workflow = { on: Record<string, { branches?: string[] } | null>; jobs: Record<string, Job> };

const text = (path: string) => readFileSync(resolve(REPO_ROOT, path), "utf8");
const workflowAt = (path: string) => yaml.load(text(path)) as Workflow;
const RELEASE_BRANCH = "release-please--branches--main";

/** A small CHANGELOG.md in the repository's shape: product sections, each with `### Unreleased` and a released version. */
const CHANGELOG = [
  "# Tutors Changelog",
  "",
  "---",
  "",
  "## Reader (`tutors-reader`)",
  "",
  "### Unreleased",
  "",
  "#### Fixes",
  "",
  "- Enrollment export reads with the service key (none) (PR #688)",
  "",
  "### v18.0.0 (2026-12)",
  "",
  "- A high-contrast theme (dom) (PR #642)",
  "",
  "---",
  "",
  "## Live (`tutors-live`)",
  "",
  "### Unreleased",
  "",
  "### v18.0.0 (2026-12)",
  "",
  "- Learning events are published by the server (network) (PR #481)",
  "",
  "---",
  "",
  "## Development",
  "",
  "### Unreleased",
  "",
  "- release-please keeps the release pull request (none) (PR #710)",
  "",
  "### v18.0.0 (2026-12)",
  ""
].join("\n");

/** The lines of a `## ` section of `changelog` whose heading starts with `name`. */
function section(changelog: string, name: string): string[] {
  const lines = changelog.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## ${name}`));
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return lines.slice(start, end < 0 ? lines.length : end);
}

describeFeature(feature, ({ Rule }) => {
  Rule(
    "Tutors shall accept a pull request title only when it reads type(scope)!: subject with a type the release-please configuration knows, counting feat as a minor release, fix, perf, revert and security as a patch, and a ! after the type or scope as a major release.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      const theCheck = () => expect(typeof checkTitle).toBe("function");
      RuleScenarioOutline("Titles release-please can read pass, with the release they ask for", ({ Given, Then }, variables) => {
        Given("the pull request title check", theCheck);
        Then("the title <title> passes as {string}", () => {
          expect(checkTitle(variables.title), variables.title).toMatchObject({ ok: true, bump: variables.bump });
        });
      });
      RuleScenarioOutline("Titles release-please cannot read fail, saying why", ({ Given, Then }, variables) => {
        Given("the pull request title check", theCheck);
        Then("the title <title> fails with {string}", () => {
          const verdict = checkTitle(variables.title);
          expect(verdict.ok, variables.title).toBe(false);
          if (!verdict.ok) expect(verdict.reason).toContain(variables.reason);
        });
      });
      RuleScenario("The check knows exactly the types release-please is configured for", ({ Given, Then }) => {
        Given("the pull request title check", theCheck);
        Then("its types are the types of the release-please configuration's changelog sections", () => {
          const config = JSON.parse(text(".github/release-please/config.json")) as { "changelog-sections": { type: string }[] };
          const byName = (a: string, b: string) => a.localeCompare(b);
          expect([...TYPES].sort(byName)).toEqual(config["changelog-sections"].map((s) => s.type).sort(byName));
        });
      });
    }
  );

  Rule(
    "When the release pull request carries version X.Y.Z, tutors shall put a vX.Y.Z heading of the month over the CHANGELOG.md entries under each product section's Unreleased heading, under an empty Unreleased heading, leaving a section with no unreleased entries or with that heading already unchanged.",
    ({ RuleScenario }) => {
      let changelog = "";
      let first: Stamp | undefined;
      let second: Stamp | undefined;
      const given = () => {
        changelog = CHANGELOG;
        first = second = undefined;
      };
      const stamp = (_ctx: unknown, version: string, month: string) => {
        first = stampChangelog(changelog, version, month);
      };
      RuleScenario("Each section with unreleased entries gets the version heading", ({ Given, When, Then, And }) => {
        Given("a changelog whose {string} and {string} sections have unreleased entries and whose {string} section has none", given);
        When("it is stamped for {string} in {string}", stamp);
        Then("the {string} and {string} sections are stamped", (_ctx: unknown, a: string, b: string) => {
          expect(first!.stamped.map((title) => title.split(" ")[0])).toEqual([a, b]);
        });
        And("each of them reads {string}, then {string}, then its entries", (_ctx: unknown, unreleased: string, heading: string) => {
          for (const name of first!.stamped) {
            const lines = section(first!.text, name).filter((line) => line.trim() !== "");
            const at = lines.indexOf(unreleased);
            expect(lines[at + 1]).toBe(heading);
            expect(lines[at + 2]).not.toMatch(/^#{2,3}\s/);
            expect(lines[at + 2]).not.toBe(heading);
          }
        });
        And("the {string} section is unchanged", (_ctx: unknown, name: string) => {
          expect(section(first!.text, name)).toEqual(section(changelog, name));
        });
        And("check:migrations reads {string} as a released version", (_ctx: unknown, version: string) => {
          expect(releasedVersions(changelog).has(version)).toBe(false);
          expect(releasedVersions(first!.text).has(version)).toBe(true);
        });
      });
      RuleScenario("Stamping twice changes nothing", ({ Given, When, And, Then }) => {
        Given("a changelog whose {string} and {string} sections have unreleased entries and whose {string} section has none", given);
        When("it is stamped for {string} in {string}", stamp);
        And("it is stamped for {string} in {string} again", (_ctx: unknown, version: string, month: string) => {
          second = stampChangelog(first!.text, version, month);
        });
        Then("the second stamp changes nothing", () => {
          expect(second!.text).toBe(first!.text);
          expect(second!.stamped).toEqual([]);
          expect(second!.already).toEqual(first!.stamped);
        });
      });
      RuleScenario("The release workflow stamps the release pull request through the contents API", ({ Given, Then, And }) => {
        let job: Job = {};
        Given("the release-please workflow", () => {
          job = workflowAt(".github/workflows/release-please.yml").jobs["pull-request"]!;
        });
        Then("its pull request job runs the stamp script on the release pull request's CHANGELOG.md", () => {
          const stampStep = job.steps!.find((step) => step.run?.includes("release-changelog-stamp.ts"));
          expect(stampStep?.run).toContain("contents/CHANGELOG.md?ref=$RELEASE_BRANCH");
          expect(stampStep?.run).toContain('--version "$version"');
        });
        And("it writes the stamped file to {string} with the contents API, never with git credentials", (_ctx: unknown, branch: string) => {
          const env = (workflowAt(".github/workflows/release-please.yml") as unknown as { env: Record<string, string> }).env;
          expect(env.RELEASE_BRANCH).toBe(branch);
          const stampStep = job.steps!.find((step) => step.run?.includes("release-changelog-stamp.ts"))!;
          expect(stampStep.run).toContain('gh api -X PUT "repos/$GITHUB_REPOSITORY/contents/CHANGELOG.md"');
          expect(stampStep.run).not.toMatch(/git push/);
          for (const step of job.steps!.filter((s) => s.uses?.startsWith("actions/checkout@"))) {
            expect(step.with?.["persist-credentials"]).toBe(false);
          }
        });
      });
    }
  );

  Rule(
    "When the release pull request's branch is pushed or dispatched, tutors shall tag its head as the next release candidate only once CHANGELOG.md is stamped for the version in package.json, and on a push only while the repository variable RELEASE_PR_AUTO_CANDIDATE is true.",
    ({ RuleScenario }) => {
      RuleScenario("The candidate dispatch reads the release pull request's version and waits for the stamp", ({ Given, Then, And }) => {
        let workflow: Workflow = { on: {}, jobs: {} };
        let version = "";
        Given("the release candidate dispatch workflow", () => {
          workflow = workflowAt(".github/workflows/release-dispatch.yml");
          version = workflow.jobs.candidate!.steps!.find((step) => step.name === "Work out the version")!.run!;
        });
        Then("it runs on pushes to {string} and {string} and by hand", (_ctx: unknown, a: string, b: string) => {
          expect(workflow.on.push?.branches).toEqual([a, b]);
          expect(Object.keys(workflow.on)).toContain("workflow_dispatch");
        });
        And("on the release pull request's branch the version is package.json's", () => {
          expect(version).toMatch(new RegExp(`${RELEASE_BRANCH}\\)[\\s\\S]*?version="\\$package"`));
        });
        And("the head is not a candidate until the stamp check passes", () => {
          expect(version).toContain('release-changelog-stamp.ts --version "$version" --check');
          const stampAt = version.indexOf("release-changelog-stamp.ts");
          expect(version.slice(stampAt, version.indexOf('echo "ready=true"'))).toContain('echo "ready=false"');
        });
        And("a push is not a candidate unless RELEASE_PR_AUTO_CANDIDATE is {string}", (_ctx: unknown, value: string) => {
          const step = workflow.jobs.candidate!.steps!.find((s) => s.name === "Work out the version")!;
          expect(step.env?.AUTO_CANDIDATE).toBe("${{ vars.RELEASE_PR_AUTO_CANDIDATE }}");
          expect(version).toContain(`[ "$GITHUB_EVENT_NAME" = "push" ] && [ "$AUTO_CANDIDATE" != "${value}" ]`);
        });
        And("the tagged head carries a {string} commit status", (_ctx: unknown, context: string) => {
          const tag = workflow.jobs.candidate!.steps!.find((s) => s.name === "Tag the next release candidate")!;
          expect(tag.run).toContain(`-f context="${context}"`);
          expect(workflow.jobs.candidate!.permissions?.statuses).toBe("write");
        });
        And("the harness verdict can be posted on the release pull request", () => {
          const report = text(".github/workflows/release-harness-report.yml");
          const check = /grep -Eq '(\^\(release\/[^']+)'/.exec(report)?.[1];
          expect(check).toBeDefined();
          const accepts = new RegExp(check!.replaceAll("\\/", "/"));
          expect(accepts.test(RELEASE_BRANCH)).toBe(true);
          expect(accepts.test("release/18.1.0")).toBe(true);
          expect(accepts.test("feature/x")).toBe(false);
        });
      });
    }
  );

  Rule(
    "When a release pull request has been merged, tutors shall tag the release with the workflow token and start the image promotion with require_promotion before it starts the release assets and the npm publish, starting neither when the images are not promoted.",
    ({ RuleScenario }) => {
      RuleScenario("Merging the release pull request promotes, then attaches and publishes", ({ Given, Then, And }) => {
        let workflow: Workflow = { on: {}, jobs: {} };
        let publish: Step[] = [];
        Given("the release-please workflow", () => {
          workflow = workflowAt(".github/workflows/release-please.yml");
          publish = workflow.jobs.publish!.steps!;
        });
        Then("its release job tags with the workflow token and opens no pull request", () => {
          const step = workflow.jobs.release!.steps!.find((s) => s.uses?.startsWith("googleapis/release-please-action@"))!;
          expect(step.with?.token).toBe("${{ github.token }}");
          expect(step.with?.["skip-github-pull-request"]).toBe(true);
          expect(workflow.jobs.publish!.needs).toBe("release");
          expect(workflow.jobs.publish!.if).toBe("needs.release.outputs.created == 'true'");
        });
        And("its publish job starts {string} on the tag with {string} and waits for it", (_ctx: unknown, file: string, input: string) => {
          const run = publish[0]!.run!;
          expect(run).toContain(`gh workflow run ${file} --repo "$GITHUB_REPOSITORY" --ref "$TAG" -f ${input}`);
          expect(run).toContain("--exit-status");
        });
        And("it starts {string} and {string} with the tag only after that run succeeded", (_ctx: unknown, assets: string, npm: string) => {
          // A step runs only when the steps before it succeeded, and the promotion step exits 1 when the run failed.
          expect(publish[0]!.run).not.toContain(assets);
          expect(publish[0]!.if).toBeUndefined();
          const later = publish
            .slice(1)
            .map((s) => s.run ?? "")
            .join("\n");
          expect(later).toContain(`gh workflow run ${assets}`);
          expect(later).toContain(`gh workflow run ${npm}`);
          expect(later).toContain('-f "tag=$TAG"');
          expect(publish.slice(1).every((s) => s.if === undefined)).toBe(true);
        });
        And("the release-please action is pinned by commit", () => {
          for (const job of Object.values(workflow.jobs)) {
            for (const step of job.steps ?? []) {
              if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
            }
          }
        });
      });
    }
  );

  Rule("Where the repository variable RELEASE_PLEASE is not true, tutors shall neither tag a release nor open or update a release pull request.", ({ RuleScenario }) => {
    RuleScenario("With the switch every push to main tags a merged release pull request and keeps the next one", ({ Given, Then, And }) => {
      let workflow: Workflow & { concurrency?: { group: string; "cancel-in-progress": boolean } } = { on: {}, jobs: {} };
      Given("the release-please workflow", () => {
        workflow = workflowAt(".github/workflows/release-please.yml");
      });
      Then("it runs on every push to {string} and by hand, one run at a time and never cancelled", (_ctx: unknown, branch: string) => {
        expect(workflow.on.push?.branches).toEqual([branch]);
        expect(Object.keys(workflow.on)).toContain("workflow_dispatch");
        expect(workflow.concurrency).toEqual({ group: "release-please", "cancel-in-progress": false });
      });
      And("its pull request job keeps the release pull request after the release job has tagged", () => {
        const job = workflow.jobs["pull-request"]!;
        expect(job.needs).toBe("release");
        const step = job.steps!.find((s) => s.uses?.startsWith("googleapis/release-please-action@"))!;
        expect(step.with?.["skip-github-release"]).toBe(true);
        expect(step.with?.token).toBe("${{ steps.app-token.outputs.token || github.token }}");
      });
    });
    RuleScenario("Without the switch nothing runs", ({ Given, Then, And }) => {
      let workflow: Workflow = { on: {}, jobs: {} };
      Given("the release-please workflow", () => {
        workflow = workflowAt(".github/workflows/release-please.yml");
      });
      Then("its release job runs only in {string} and only when RELEASE_PLEASE is {string}", (_ctx: unknown, repo: string, value: string) => {
        expect(workflow.jobs.release!.if).toBe(`github.repository == '${repo}' && vars.RELEASE_PLEASE == '${value}'`);
      });
      And("every other job needs the release job", () => {
        for (const [name, job] of Object.entries(workflow.jobs)) {
          if (name === "release") continue;
          expect([job.needs].flat(), name).toContain("release");
          // A job that needs another is skipped when that one is, unless its `if` says always().
          expect(job.if ?? "", name).not.toMatch(/always\(\)|!cancelled\(\)|failure\(\)/);
        }
      });
    });
  });

  Rule(
    "Tutors shall leave the release pull request's bookkeeping out of the release changelog: its merge, its squash and the commits release-please pushes to its branch.",
    ({ RuleScenario }) => {
      RuleScenario("The release pull request is bookkeeping, a feature is not", ({ Given, Then, And }) => {
        Given("the release changelog's reading of first-parent commits", () => expect(typeof pullRequestOf).toBe("function"));
        Then("the merge of {string} as pull request {int} is bookkeeping", (_ctx: unknown, branch: string, pr: number) => {
          const read = pullRequestOf({ sha: "a", subject: `Merge pull request #${pr} from ${branch}`, body: "chore(release): 18.1.0" });
          expect(read).toMatchObject({ pr, release: true });
        });
        And("the squash {string} is bookkeeping", (_ctx: unknown, subject: string) => {
          expect(pullRequestOf({ sha: "b", subject, body: "" }).release).toBe(true);
        });
        And("the commit {string} is bookkeeping", (_ctx: unknown, subject: string) => {
          expect(pullRequestOf({ sha: "c", subject, body: "" })).toMatchObject({ pr: null, release: true });
        });
        And("the squash {string} is pull request {int} and not bookkeeping", (_ctx: unknown, subject: string, pr: number) => {
          expect(pullRequestOf({ sha: "d", subject, body: "" })).toMatchObject({ pr, release: false });
        });
      });
    }
  );
});
