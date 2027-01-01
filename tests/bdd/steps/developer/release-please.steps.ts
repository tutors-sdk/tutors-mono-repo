import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { addedEntries, type Entry } from "../../../../tools/scripts/checks/changelog-entry.ts";
import { TYPES, checkTitle } from "../../../../tools/scripts/checks/pr-title.ts";
import { releasedVersions } from "../../../../tools/scripts/checks/migrations.ts";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";
import { stampChangelog, type Stamp } from "../../../../tools/scripts/release-changelog-stamp.ts";
import { pullRequestOf } from "../../../../tools/scripts/release-changelog.ts";
import { gateStatus, renderComment, type GateStatus, type Outcome, type WaitState } from "../../../../tools/scripts/release-report-comment.ts";

const feature = await loadFeature("tests/bdd/features/developer/release-please.feature");

type Step = { name?: string; id?: string; uses?: string; run?: string; if?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Job = { if?: string; needs?: string | string[]; steps?: Step[]; permissions?: Record<string, string>; outputs?: Record<string, string> };
type Workflow = { on: Record<string, { branches?: string[] } | null>; jobs: Record<string, Job> };

const text = (path: string) => readFileSync(resolve(REPO_ROOT, path), "utf8");
const workflowAt = (path: string) => yaml.load(text(path)) as Workflow;
const RELEASE_BRANCH = "release-please--branches--main--components--tutors";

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

/** The -U0 diff git makes from `before` to `after`, as the CHANGELOG entry check reads it. */
function diffOf(before: string, after: string): string {
  const dir = mkdtempSync(join(tmpdir(), "changelog-entry-"));
  writeFileSync(join(dir, "a.md"), before);
  writeFileSync(join(dir, "b.md"), after);
  // The PATH's git, as the check runs it in CI; a test, run on a developer's or the runner's machine.
  return spawnSync("git", ["diff", "--no-index", "--unified=0", "--no-color", "a.md", "b.md"], { cwd: dir, encoding: "utf8" }).stdout; // NOSONAR
}

/** `changelog` with `lines` inserted after the first line equal to `anchor` at or after the `## ` heading starting `section`. */
function insertAfter(changelog: string, section: string, anchor: string, lines: string[]): string {
  const all = changelog.split("\n");
  const from = all.findIndex((line) => line.startsWith(`## ${section}`));
  const at = all.findIndex((line, i) => i > from && line === anchor);
  expect(at, `${anchor} in ${section}`).toBeGreaterThan(from);
  all.splice(at + 1, 0, "", ...lines);
  return all.join("\n");
}

/**
 * Runs a workflow step's shell the way GitHub runs it (bash -e), in a scratch directory, with `gh` and any other
 * command in `stubs` replaced by a stand-in that logs its arguments to $STUB_DIR/calls.log.
 */
function runStep(script: string, env: Record<string, string>, stubs: Record<string, string>, files: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "release-step-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\necho "${name} $*" >> "$STUB_DIR/calls.log"\n${body}\n`, { mode: 0o755 });
  }
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  for (const name of ["calls.log", "output", "summary"]) writeFileSync(join(dir, name), "");
  // The stand-ins come first on the PATH on purpose: that is how the step meets a fake gh.
  const options = {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      STUB_DIR: dir,
      GITHUB_OUTPUT: join(dir, "output"),
      GITHUB_STEP_SUMMARY: join(dir, "summary"),
      GITHUB_REPOSITORY: "tutors-sdk/tutors-mono-repo",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_RUN_ID: "1",
      ...env
    }
  } as const;
  const result = spawnSync("bash", ["-e", "-c", script], options); // NOSONAR typescript:S4036
  const read = (name: string) => readFileSync(join(dir, name), "utf8");
  return { status: result.status, out: `${result.stdout}${result.stderr}`, outputs: read("output"), calls: read("calls.log") };
}

const SHA = "0123456789abcdef0123456789abcdef01234567";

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
          job = workflowAt(".github/workflows/release-please.yml").jobs.stamp!;
        });
        Then("its stamp job runs the stamp script on the release pull request's CHANGELOG.md", () => {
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
          // From the promotion on; the release gate check before it is Rule 0926's.
          const steps = workflow.jobs.publish!.steps!;
          publish = steps.slice(steps.findIndex((s) => s.name === "Promote the judged candidate's images"));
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
      Then("it runs on every push to {string}, on a schedule and by hand, one run at a time and never cancelled", (_ctx: unknown, branch: string) => {
        expect(workflow.on.push?.branches).toEqual([branch]);
        expect(Object.keys(workflow.on)).toEqual(["push", "schedule", "workflow_dispatch"]);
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
        expect(workflow.jobs.release!.if).toBe(`github.repository == '${repo}' && vars.RELEASE_PLEASE == '${value}' && github.event_name == 'push'`);
      });
      And("every other job needs the release job, or a job that needs it, and runs without the switch only if that job ran", () => {
        const needsRelease = (name: string): boolean => name === "release" || [workflow.jobs[name]!.needs ?? []].flat().some(needsRelease);
        for (const [name, job] of Object.entries(workflow.jobs)) {
          if (name === "release") continue;
          expect(needsRelease(name), name).toBe(true);
          // A job that needs another is skipped when that one is, unless its `if` says always(): then it checks the
          // switch itself (claims, on the schedule) or that a job behind the switch succeeded (stamp, snapshot).
          if (/always\(\)|!cancelled\(\)|failure\(\)/.test(job.if ?? "")) {
            expect(job.if, name).toMatch(/(?:vars\.RELEASE_PLEASE == 'true')|(?:needs\.pull-request\.result == 'success'$)|(?:needs\.publish\.outputs\.promoted == 'true'$)/);
          }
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

  Rule(
    'If a pull request to main adds no line under a "### Unreleased" heading of CHANGELOG.md, then tutors shall fail its CHANGELOG entry check, unless its head is a branch of this repository for the release pull request, a release/X.Y.Z branch, a Dependabot update or a deploy pin.',
    ({ RuleScenario }) => {
      let after = "";
      let entries: Entry[] = [];
      const given = () => {
        after = CHANGELOG;
        entries = [];
      };
      const check = () => {
        entries = addedEntries(after, diffOf(CHANGELOG, after));
      };
      const oneEntry = (_ctx: unknown, name: string) => {
        expect(entries).toHaveLength(1);
        expect(entries[0]!.section.startsWith(name)).toBe(true);
      };
      RuleScenario("A line added under Unreleased is an entry, wherever its sub-heading", ({ Given, When, Then }) => {
        Given("a changelog with {string} sections for {string} and {string}", given);
        When("a pull request adds {string} under the Reader's {string}", (_ctx: unknown, line: string, heading: string) => {
          after = insertAfter(CHANGELOG, "Reader", "### Unreleased", [heading, "", line]);
          check();
        });
        Then("the check finds one entry, in the {string} section", oneEntry);
      });
      RuleScenario("A (none) hint is an entry", ({ Given, When, Then }) => {
        Given("a changelog with {string} sections for {string} and {string}", given);
        When("a pull request adds {string} under the Development's Unreleased heading", (_ctx: unknown, line: string) => {
          after = insertAfter(CHANGELOG, "Development", "### Unreleased", [line]);
          check();
        });
        Then("the check finds one entry, in the {string} section", oneEntry);
      });
      RuleScenario("A line under a released version, a heading or a blank line is not an entry", ({ Given, When, Then }) => {
        Given("a changelog with {string} sections for {string} and {string}", given);
        When("a pull request adds a line under {string}, a {string} heading and a blank line under Unreleased", (_ctx: unknown, released: string, heading: string) => {
          after = insertAfter(CHANGELOG, "Reader", released, ["- A late addition to a shipped release (dom) (PR #700)"]);
          after = insertAfter(after, "Live", "### Unreleased", [heading, ""]);
          check();
        });
        Then("the check finds no entry", () => {
          expect(diffOf(CHANGELOG, after)).toContain("+- A late addition");
          expect(entries).toEqual([]);
        });
      });
      RuleScenario("The workflow exempts the bot and release branches by head branch, never by title", ({ Given, Then, And }) => {
        let source = "";
        let job: Job = {};
        Given("the CHANGELOG entry workflow", () => {
          source = text(".github/workflows/changelog-entry.yml");
          job = (yaml.load(source) as Workflow).jobs.entry!;
        });
        Then("its job is skipped for this repository's {string}, {string}, {string} and {string} branches", (_ctx: unknown, ...refs: string[]) => {
          const condition = job.if!;
          expect(condition).toContain("github.event.pull_request.head.repo.full_name == github.repository");
          expect(condition).toMatch(/^\$\{\{ !\(/);
          for (const ref of refs) {
            expect(condition).toContain(ref.endsWith("/") || ref.endsWith("-") ? `startsWith(github.head_ref, '${ref}')` : `github.head_ref == '${ref}'`);
          }
        });
        And("nothing in it reads the pull request's title", () => {
          expect(source).not.toMatch(/pull_request\.title|PR_TITLE/);
        });
        And("it runs the check with Node, read-only and without credentials", () => {
          expect(job.permissions).toEqual({ contents: "read" });
          const checkout = job.steps!.find((s) => s.uses?.startsWith("actions/checkout@"))!;
          expect(checkout.with?.["persist-credentials"]).toBe(false);
          const run = job.steps!.find((s) => s.run?.includes("changelog-entry.ts"))!;
          expect(run.run).toBe('node --no-warnings tools/scripts/checks/changelog-entry.ts --base "$BASE_SHA" --head "$HEAD_SHA"');
        });
      });
    }
  );

  Rule(
    "When a pull request to main is opened or its head moves, tutors shall set the head's \"Release gate\" commit status to pending for this repository's release pull request whose head has no gate yet, and to success for any other pull request whose head has no gate.",
    ({ RuleScenario }) => {
      RuleScenario("Every pull request gets a gate, and only the release pull request waits", ({ Given, Then, And }) => {
        let source = "";
        let workflow: Workflow = { on: {}, jobs: {} };
        let job: Job = {};
        const mark = (ref: string, repo: string, current: string) =>
          runStep(
            job.steps![0]!.run!,
            { ...(job as unknown as { env: Record<string, string> }).env, HEAD_SHA: SHA, HEAD_REF: ref, HEAD_REPO: repo, CURRENT: current },
            { gh: 'case "$*" in *"/status --jq"*) printf \'%s\\n\' "$CURRENT" ;; esac' }
          );
        const posted = (calls: string) => calls.split("\n").filter((line) => line.includes(`statuses/${SHA}`));
        Given("the release gate workflow", () => {
          source = text(".github/workflows/release-gate.yml");
          workflow = yaml.load(source) as Workflow;
          job = workflow.jobs.gate!;
        });
        Then("it runs on pull_request_target for pull requests to {string}, with statuses write and no other permission", (_ctx: unknown, branch: string) => {
          expect(Object.keys(workflow.on)).toEqual(["pull_request_target"]);
          expect(workflow.on.pull_request_target?.branches).toEqual([branch]);
          expect((workflow as unknown as { permissions: unknown }).permissions).toEqual({});
          expect(job.permissions).toEqual({ statuses: "write" });
        });
        And("it checks nothing out and reads the pull request only through env", () => {
          expect(job.steps!.every((s) => s.uses === undefined)).toBe(true);
          for (const step of job.steps!) expect(step.run).not.toContain("${{");
          expect(source).not.toMatch(/pull_request\.(title|body)|head_ref/);
        });
        And("the release pull request's head is set pending only when it has no {string} status", (_ctx: unknown, context: string) => {
          const fresh = mark(RELEASE_BRANCH, "tutors-sdk/tutors-mono-repo", "");
          expect(fresh.status, fresh.out).toBe(0);
          expect(posted(fresh.calls)).toHaveLength(1);
          expect(posted(fresh.calls)[0]).toContain("state=pending");
          expect(posted(fresh.calls)[0]).toContain(`context=${context}`);
          for (const current of ["pending", "success", "failure"]) {
            expect(posted(mark(RELEASE_BRANCH, "tutors-sdk/tutors-mono-repo", current).calls), current).toEqual([]);
          }
          const fork = mark(RELEASE_BRANCH, "someone/tutors-mono-repo", "");
          expect(posted(fork.calls)[0]).toContain("state=failure");
        });
        And("any other head is set success, {string}, only when it has no {string} status", (_ctx: unknown, description: string, context: string) => {
          const fresh = mark("fix/quiz-wall", "someone/tutors-mono-repo", "");
          expect(fresh.status, fresh.out).toBe(0);
          expect(posted(fresh.calls)).toHaveLength(1);
          expect(posted(fresh.calls)[0]).toContain("state=success");
          expect(posted(fresh.calls)[0]).toContain(`context=${context}`);
          expect(posted(fresh.calls)[0]).toContain(`description=${description}`);
          expect(posted(mark("fix/quiz-wall", "tutors-sdk/tutors-mono-repo", "pending").calls)).toEqual([]);
        });
      });
    }
  );

  Rule(
    'When a release candidate is cut from the release pull request, tutors shall set the "Release gate" status of the candidate\'s commit pending, and set it to success only when the harness verdict for the rc tag that names that commit has exit code 0.',
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenarioOutline("The harness verdict decides the gate", ({ Given, When, Then }, variables) => {
        let candidate = "";
        let gate: GateStatus | undefined;
        Given("the release gate of candidate {string}", (_ctx: unknown, value: string) => {
          candidate = value;
        });
        When('the wait for the harness ended "<wait>" with the outcome "<outcome>"', () => {
          const outcome = variables.outcome === "none" ? undefined : (variables.outcome as Outcome);
          gate = gateStatus(candidate, variables.wait as WaitState, outcome);
        });
        Then('the gate is "<state>"', () => {
          expect(gate!.state).toBe(variables.state);
          expect(gate!.description.length).toBeLessThanOrEqual(140);
          expect(gate!.description).toContain(`v${candidate}`);
          // release-please.yml's publish job opens only on this wording (Rule 0926).
          expect(/ passed the release harness/.test(gate!.description)).toBe(gate!.state === "success");
        });
      });
      RuleScenario("The cut sets the gate pending and the report sets it from the verdict", ({ Given, Then, And }) => {
        let dispatch: Workflow = { on: {}, jobs: {} };
        let report: Job = {};
        let gateStep: Step = {};
        Given("the release candidate dispatch workflow", () => {
          dispatch = workflowAt(".github/workflows/release-dispatch.yml");
          report = workflowAt(".github/workflows/release-harness-report.yml").jobs.report!;
          gateStep = report.steps!.find((s) => s.name === "Set the release gate")!;
        });
        Then("cutting a candidate on {string} sets its {string} pending", (_ctx: unknown, branch: string, context: string) => {
          const tag = dispatch.jobs.candidate!.steps!.find((s) => s.name === "Tag the next release candidate")!.run!;
          const cut = tag.slice(tag.indexOf(`if [ "$GITHUB_REF_NAME" = "${branch}" ]; then`));
          expect(cut).toContain(`-f state=pending -f context="${context}"`);
          expect(cut).not.toContain("|| echo");
        });
        And("the report workflow sets the {string} of the candidate's commit from the verdict, whatever happened before it", (_ctx: unknown, context: string) => {
          expect(report.permissions?.statuses).toBe("write");
          expect(gateStep.if).toBe(`always() && steps.inputs.outcome == 'success' && env.BRANCH == '${RELEASE_BRANCH}'`);
          expect(gateStep.env).toMatchObject({ STATE: "${{ steps.wait.outputs.state }}", OUTCOME: "${{ steps.comment.outputs.outcome }}" });
          expect(gateStep.run).toContain('release:report-comment gate --candidate "$CANDIDATE"');
          expect(gateStep.run).toContain(`statuses/$SHA" --silent -f "state=$state" -f "context=${context}"`);
          const comment = report.steps!.find((s) => s.name === "Post or update the comment")!.run!;
          expect(comment.indexOf('echo "outcome=')).toBeGreaterThan(-1);
          expect(comment.indexOf('echo "outcome=')).toBeLessThan(comment.indexOf("gh pr list"));
        });
        And("the report workflow opens the gate only when the rc tag names that commit", () => {
          expect(gateStep.run).toContain('git/ref/tags/v$CANDIDATE" --jq .object.sha');
          expect(gateStep.run).toMatch(/if \[ "\$tagged" != "\$SHA" \]; then\s+state=error/);
        });
      });
    }
  );

  Rule(
    'When the harness verdict for a release candidate is posted on the release pull request, tutors shall link the "Release gate" status to that comment and the comment to the candidate\'s report page.',
    ({ RuleScenario }) => {
      const commentAt = (ranAt: string) => renderComment({ candidate: "18.1.0-rc.2", runId: 1, report: { schemaVersion: 1, mode: "release", verdict: "pass", ranAt } });
      RuleScenario("The gate opens the verdict, and the verdict opens the report", ({ Given, Then, And }) => {
        let body = "";
        Given("a harness report of a candidate that ran at {string}", (_ctx: unknown, ranAt: string) => {
          body = commentAt(ranAt);
        });
        Then("its comment links {string}", (_ctx: unknown, url: string) => {
          expect(body).toContain(`](${url})`);
        });
        And("the report workflow links the gate to the comment it posted, and to its own run when it posted none", () => {
          const steps = workflowAt(".github/workflows/release-harness-report.yml").jobs.report!.steps!;
          const gate = steps.find((s) => s.name === "Set the release gate")!;
          expect(steps.find((s) => s.id === "comment")!.run).toContain('echo "url=$url" >> "$GITHUB_OUTPUT"');
          expect(gate.env).toMatchObject({ COMMENT_URL: "${{ steps.comment.outputs.url }}" });
          expect(gate.run).toContain('"target_url=${COMMENT_URL:-$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID}"');
        });
      });
      RuleScenario("A report whose time is not a time gets no report page link", ({ Given, Then }) => {
        let body = "";
        Given("a harness report of a candidate that ran at {string}", (_ctx: unknown, ranAt: string) => {
          body = commentAt(ranAt);
        });
        Then("its comment links no report page", () => {
          expect(body).not.toContain("release-records/reports");
        });
      });
    }
  );

  Rule(
    'If a merged release pull request\'s head carries no "Release gate" success from a harness verdict, then tutors shall promote no image and start neither the release assets nor the npm publish.',
    ({ RuleScenario }) => {
      RuleScenario("The publish job checks the gate before anything is promoted", ({ Given, Then, And }) => {
        let job: Job = {};
        let check: Step = {};
        const run = (head: string, gate: string) =>
          runStep(
            check.run!,
            { RELEASE_SHA: SHA, TAG: "v18.1.0", RELEASE_BRANCH, HEAD: head, GATE: gate },
            { gh: 'case "$*" in *"/pulls "*) printf \'%s\\n\' "$HEAD" ;; *"/statuses"*) printf \'%s\\n\' "$GATE" ;; esac' }
          );
        Given("the release-please workflow", () => {
          job = workflowAt(".github/workflows/release-please.yml").jobs.publish!;
          check = job.steps![0]!;
        });
        Then("its publish job's first step reads the {string} of the merged release pull request's head", (_ctx: unknown, context: string) => {
          expect(check.name).toBe("Check the release gate of the merged release pull request");
          expect(check.run).toContain("commits/$RELEASE_SHA/pulls");
          expect(check.run).toContain(`select(.context == "${context}")`);
          expect(job.steps!.findIndex((s) => s.run?.includes("image-build.yml"))).toBeGreaterThan(0);
        });
        And("only a success from GitHub Actions that says the candidate passed the release harness lets it go on", () => {
          const passed = gateStatus("18.1.0-rc.2", "done", "pass").description;
          expect(run(SHA, `success github-actions[bot] ${passed}`).status).toBe(0);
          for (const gate of [
            "none",
            "pending github-actions[bot] v18.1.0-rc.2: waiting for the release harness",
            `failure github-actions[bot] ${gateStatus("18.1.0-rc.2", "done", "fail").description}`,
            "success github-actions[bot] Not a release pull request",
            `success someone ${passed}`
          ]) {
            expect(run(SHA, gate).status, gate).toBe(1);
          }
          expect(run("", `success github-actions[bot] ${passed}`).status).toBe(1);
        });
        And("the publish job can read pull requests and statuses and write nothing but workflow runs", () => {
          expect(job.permissions).toEqual({ actions: "write", "pull-requests": "read", statuses: "read" });
        });
      });
    }
  );

  Rule("Where the repository variable RELEASE_PLEASE is true, tutors shall cut no release candidate from a release/X.Y.Z branch.", ({ RuleScenario }) => {
    const version = (branch: string, releasePlease: string) => {
      const step = workflowAt(".github/workflows/release-dispatch.yml").jobs.candidate!.steps!.find((s) => s.name === "Work out the version")!;
      expect(step.env?.RELEASE_PLEASE).toBe("${{ vars.RELEASE_PLEASE }}");
      // gh says no tag exists; package.json carries the branch's version, and the claims file is there.
      return runStep(
        step.run!,
        { GITHUB_REF_NAME: branch, GITHUB_EVENT_NAME: "push", RELEASE_PLEASE: releasePlease, AUTO_CANDIDATE: "" },
        { gh: "exit 1" },
        { "package.json": JSON.stringify({ version: branch.replace(/^release\/v?/, "") }), "release/claims.yaml": "claims: []\n" }
      );
    };
    RuleScenario("With release-please on, a hotfix goes through the release pull request", ({ Given, Then }) => {
      Given("the release candidate dispatch workflow", () => expect(text(".github/workflows/release-dispatch.yml")).toContain("RELEASE_PLEASE"));
      Then(
        "a push to {string} with RELEASE_PLEASE {string} fails before a version is worked out, saying hotfixes go through the release pull request",
        (_ctx: unknown, branch: string, value: string) => {
          const r = version(branch, value);
          expect(r.status).toBe(1);
          expect(r.out).toContain("goes through the release pull request");
          expect(r.outputs).toContain("ready=false");
          expect(r.outputs).not.toContain("version=");
        }
      );
    });
    RuleScenario("With release-please off, a release branch is a candidate, as the rollback", ({ Given, Then }) => {
      Given("the release candidate dispatch workflow", () => expect(text(".github/workflows/release-dispatch.yml")).toContain("RELEASE_PLEASE"));
      Then("a push to {string} with RELEASE_PLEASE {string} works out version {string} from the branch", (_ctx: unknown, branch: string, value: string, expected: string) => {
        const r = version(branch, value);
        expect(r.status, r.out).toBe(0);
        expect(r.outputs).toContain(`version=${expected}\n`);
        expect(r.outputs).toContain("ready=true\n");
      });
    });
  });

  // Rules 0928-0931: the release/X.Y.Z snapshot for Netlify.
  const OTHER = "fedcba9876543210fedcba9876543210fedcba98";
  const TAG_OBJECT = "1111111111111111111111111111111111111111";
  // Like the real gh: a 404 prints its body to stdout, even with --jq, and exits 1.
  const NOT_FOUND = '{"message":"Not Found","documentation_url":"https://docs.github.com/rest/git/refs#get-a-reference","status":"404"}';
  const snapshotGh =
    'case "$*" in *"git/ref/tags/"*) printf \'%s\\n\' "$TAG_OBJ" ;; *"git/tags/"*) printf \'%s\\n\' "$TAG_COMMIT" ;; *"git/ref/heads/"*) [ -n "$BRANCH_AT" ] || { printf \'%s\\n\' "$NOT_FOUND"; exit 1; }; printf \'%s\\n\' "$BRANCH_AT" ;; esac';
  let snapshot: Job = {};
  let snapshotRun: ReturnType<typeof runStep> | undefined;
  const theSnapshotJob = () => {
    snapshot = workflowAt(".github/workflows/release-please.yml").jobs.snapshot!;
    snapshotRun = undefined;
  };
  const runSnapshot = (env: Record<string, string>) => {
    snapshotRun = runStep(snapshot.steps![0]!.run!, { TAG_OBJ: "", TAG_COMMIT: "", BRANCH_AT: "", NOT_FOUND, ...env }, { gh: snapshotGh });
  };
  const created = () => (snapshotRun?.calls ?? "").split("\n").filter((line) => line.includes("-X POST"));

  Rule(
    "When a final release's images have been promoted after its release gate held, tutors shall create the branch release/X.Y.Z at the commit the vX.Y.Z tag names, leaving a branch already at that commit as it is.",
    ({ RuleScenario }) => {
      RuleScenario("The snapshot is made at the tag's commit, not main's head", ({ Given, When, Then }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        When("{string} names a commit and no {string} branch exists", (_ctx: unknown, tag: string) => {
          runSnapshot({ TAG: tag, TAG_OBJ: `commit ${SHA}`, GITHUB_SHA: OTHER });
        });
        Then("{string} is created at the tag's commit", (_ctx: unknown, branch: string) => {
          expect(snapshotRun!.status, snapshotRun!.out).toBe(0);
          expect(created()).toHaveLength(1);
          expect(created()[0]).toContain(`ref=refs/heads/${branch} -f sha=${SHA}`);
          expect(snapshot.steps![0]!.run).not.toMatch(/GITHUB_SHA|heads\/main|github\.sha/);
        });
      });
      RuleScenario("An annotated tag is followed to its commit", ({ Given, When, Then }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        When("{string} is an annotated tag and no {string} branch exists", (_ctx: unknown, tag: string) => {
          runSnapshot({ TAG: tag, TAG_OBJ: `tag ${TAG_OBJECT}`, TAG_COMMIT: SHA });
        });
        Then("{string} is created at the commit the tag object names", (_ctx: unknown, branch: string) => {
          expect(snapshotRun!.status, snapshotRun!.out).toBe(0);
          expect(created()[0]).toContain(`ref=refs/heads/${branch} -f sha=${SHA}`);
        });
      });
      RuleScenario("A retry finds the branch already at the tag's commit", ({ Given, When, Then }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        When("{string} already points at the commit {string} names", (_ctx: unknown, _branch: string, tag: string) => {
          runSnapshot({ TAG: tag, TAG_OBJ: `commit ${SHA}`, BRANCH_AT: SHA });
        });
        Then("the job succeeds and creates nothing", () => {
          expect(snapshotRun!.status, snapshotRun!.out).toBe(0);
          expect(created()).toEqual([]);
        });
      });
    }
  );

  Rule(
    "If the release/X.Y.Z branch already points at a commit other than the one the vX.Y.Z tag names, then tutors shall fail the snapshot and leave the branch where it is.",
    ({ RuleScenario }) => {
      RuleScenario("A branch at another commit is reported, not moved", ({ Given, When, Then }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        When("{string} points at another commit than {string} names", (_ctx: unknown, _branch: string, tag: string) => {
          runSnapshot({ TAG: tag, TAG_OBJ: `commit ${SHA}`, BRANCH_AT: OTHER });
        });
        Then("the job fails naming both commits and writes no ref", () => {
          expect(snapshotRun!.status).toBe(1);
          expect(snapshotRun!.out).toContain(OTHER);
          expect(snapshotRun!.out).toContain(SHA);
          expect(snapshotRun!.calls).not.toMatch(/-X (POST|PATCH|DELETE)|--method/);
        });
      });
    }
  );

  Rule(
    "If the tag is not a final vX.Y.Z tag, or the release gate or the image promotion did not succeed, then tutors shall create no release/X.Y.Z snapshot.",
    ({ RuleScenario }) => {
      RuleScenario("A release candidate's tag gets no snapshot", ({ Given, When, Then }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        When("it is given the tag {string}", (_ctx: unknown, tag: string) => {
          runSnapshot({ TAG: tag, TAG_OBJ: `commit ${SHA}` });
        });
        Then("the job fails and writes no ref", () => {
          expect(snapshotRun!.status).toBe(1);
          expect(created()).toEqual([]);
        });
      });
      RuleScenario("The snapshot waits for the gate and the promotion", ({ Given, Then, And }) => {
        Given("the snapshot job of the release-please workflow", theSnapshotJob);
        Then("it runs only when the publish job says the images were promoted", () => {
          expect(snapshot.needs).toEqual(["release", "publish"]);
          expect(snapshot.if).toBe("always() && needs.publish.outputs.promoted == 'true'");
          expect(snapshot.permissions).toEqual({ contents: "write" });
        });
        And("the publish job says so only on the promotion step's last line, after the release gate check", () => {
          const publish = workflowAt(".github/workflows/release-please.yml").jobs.publish!;
          expect(publish.outputs?.promoted).toBe("${{ steps.promote.outputs.promoted }}");
          const steps = publish.steps!;
          const promote = steps.findIndex((s) => s.id === "promote");
          const gate = steps.findIndex((s) => s.name === "Check the release gate of the merged release pull request");
          expect(gate).toBeGreaterThanOrEqual(0);
          expect(gate).toBeLessThan(promote);
          const lines = steps[promote]!.run!.trim().split("\n");
          expect(lines.at(-1)!.trim()).toBe('echo "promoted=true" >> "$GITHUB_OUTPUT"');
          expect(steps[promote]!.run).toContain("--exit-status");
        });
      });
    }
  );

  Rule(
    "When a release/X.Y.Z branch is pushed at the commit its vX.Y.Z tag names, tutors shall cut no release candidate from it and finish the run without a failure.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      const push = (branch: string, at: string, tagged: string, releasePlease: string) => {
        const step = workflowAt(".github/workflows/release-dispatch.yml").jobs.candidate!.steps!.find((s) => s.name === "Work out the version")!;
        return runStep(
          step.run!,
          { GITHUB_REF_NAME: branch, GITHUB_EVENT_NAME: "push", GITHUB_SHA: at, RELEASE_PLEASE: releasePlease, AUTO_CANDIDATE: "", TAG_OBJ: `commit ${tagged}` },
          { gh: 'case "$*" in *"git/ref/tags/"*) printf \'%s\\n\' "$TAG_OBJ" ;; *) exit 1 ;; esac' },
          { "package.json": JSON.stringify({ version: branch.replace(/^release\/v?/, "") }), "release/claims.yaml": "claims: []\n" }
        );
      };
      let result: ReturnType<typeof runStep> | undefined;
      const theDispatch = () => expect(text(".github/workflows/release-dispatch.yml")).toContain("Release snapshot");
      RuleScenarioOutline("A snapshot push is skipped, whatever the switch", ({ Given, When, Then }, variables) => {
        Given("the release candidate dispatch workflow", theDispatch);
        When('{string} is pushed at the commit {string} names, with RELEASE_PLEASE "<switch>"', (_ctx: unknown, branch: string) => {
          result = push(branch, SHA, SHA, variables.switch);
        });
        Then("the run succeeds, cuts no candidate and says it is a snapshot", () => {
          expect(result!.status, result!.out).toBe(0);
          expect(result!.outputs).toContain("ready=false");
          expect(result!.outputs).not.toContain("ready=true");
          expect(result!.out).toContain("a snapshot of a shipped release");
        });
      });
      RuleScenario("Any other push to a release branch is still refused while the switch is on", ({ Given, When, Then }) => {
        Given("the release candidate dispatch workflow", theDispatch);
        When("{string} is pushed at another commit than {string} names, with RELEASE_PLEASE {string}", (_ctx: unknown, branch: string, _tag: string, value: string) => {
          result = push(branch, OTHER, SHA, value);
        });
        Then("the run fails, saying hotfixes go through the release pull request", () => {
          expect(result!.status).toBe(1);
          expect(result!.out).toContain("goes through the release pull request");
          expect(result!.outputs).toContain("ready=false");
        });
      });
    }
  );
  Rule(
    "Tutors shall keep the release pull request in release-please's single-package form, its notes shown open under Added, Fixed, Security, Reverts, Changed, Documentation and Testing with no commit type hidden, on the branch release-please--branches--main--components--tutors that every release workflow names.",
    ({ RuleScenario }) => {
      type Section = { type: string; section: string; hidden?: boolean };
      type ReleaseConfig = { "separate-pull-requests": boolean; "changelog-sections": Section[]; packages: Record<string, { component?: string }> };
      let config: ReleaseConfig;
      const theConfig = () => {
        config = JSON.parse(text(".github/release-please/config.json")) as ReleaseConfig;
      };

      RuleScenario("The notes are grouped like a changelog, with nothing hidden", ({ Given, Then, And }) => {
        Given("the release-please configuration", theConfig);
        Then("it keeps a pull request of its own for the one package", () => {
          expect(Object.keys(config.packages)).toEqual(["."]);
          expect(config["separate-pull-requests"]).toBe(true);
        });
        And("its changelog sections are {string} in that order", (_ctx: unknown, list: string) => {
          expect([...new Set(config["changelog-sections"].map((s) => s.section))]).toEqual(list.split(", "));
        });
        And("no changelog section is hidden", () => {
          expect(config["changelog-sections"].filter((s) => s.hidden)).toEqual([]);
        });
      });

      RuleScenario("Every release workflow names the release pull request's branch", ({ Given, Then, And }) => {
        Given("the release-please configuration", theConfig);
        Then("its release pull request's branch, from its component and main, is {string}", (_ctx: unknown, branch: string) => {
          expect(`release-please--branches--main--components--${config.packages["."]!.component}`).toBe(branch);
          expect(RELEASE_BRANCH).toBe(branch);
        });
        And("every release-please branch the workflows and release scripts name is that branch", () => {
          const files = [
            ...readdirSync(resolve(REPO_ROOT, ".github/workflows"))
              .filter((name) => name.endsWith(".yml"))
              .map((name) => `.github/workflows/${name}`),
            ...readdirSync(resolve(REPO_ROOT, "tools/scripts"))
              .filter((name) => name.startsWith("release") && name.endsWith(".ts"))
              .map((name) => `tools/scripts/${name}`)
          ];
          const named = files.flatMap((file) => [...text(file).matchAll(/release-please--branches--[\w-]+(?:\.[\w-]+)*/g)].map((m) => `${file}: ${m[0]}`));
          expect(named.length).toBeGreaterThan(0);
          expect(named.filter((entry) => !entry.endsWith(`: ${RELEASE_BRANCH}`))).toEqual([]);
        });
      });
    }
  );
});
