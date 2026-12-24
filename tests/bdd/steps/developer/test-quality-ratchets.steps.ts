import { matchesGlob } from "node:path";
import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import vitestConfig from "../../../../vitest.config.ts";
import mutationConfig from "../../../../tools/config/vitest.config.mutation.ts";
import nightlyMutationConfig from "../../../../tools/config/vitest.config.mutation-nightly.ts";
import {
  FLOORS_PATH,
  coverageFloorFindings,
  raisedFloors,
  type CoverageFloors,
  type CoverageSummary,
  type Metric
} from "../../../../tools/scripts/checks/coverage-floors.ts";
import {
  MUTATION_FLOORS_PATH,
  NIGHTLY_MUTATION_FLOORS_PATH,
  failingFindings,
  mutationFloorFindings,
  mutationSummary,
  type MutationFloors,
  type MutationReport
} from "../../../../tools/scripts/checks/mutation-floors.ts";
import { changedModules, pullRequestFailures, pullRequestFindings } from "../../../../tools/scripts/checks/mutation-pr.ts";
import { REPO_ROOT, readText, toPosix, walk } from "../../../../tools/scripts/checks/lib/repo.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/developer/test-quality-ratchets.feature");

type Coverage = NonNullable<NonNullable<typeof vitestConfig.test>["coverage"]> & {
  include: string[];
  exclude: string[];
  thresholds: Record<string, unknown>;
};

const METRIC_WORDS: Record<string, Metric> = { statement: "statements", line: "lines", branch: "branches", function: "functions" };

const recordedCoverageFloors = (): CoverageFloors => JSON.parse(readText(FLOORS_PATH));
const recordedMutationFloors = (): MutationFloors => JSON.parse(readText(MUTATION_FLOORS_PATH));
const strykerConfig = () => JSON.parse(readText(resolve(REPO_ROOT, "tools/config/stryker.config.json")));
const nightlyStrykerConfig = () => JSON.parse(readText(resolve(REPO_ROOT, "tools/config/stryker.nightly.config.json")));
const recordedNightlyFloors = (): MutationFloors => JSON.parse(readText(NIGHTLY_MUTATION_FLOORS_PATH));
const ciJobs = () =>
  (yaml.load(readText(resolve(REPO_ROOT, ".github/workflows/ci.yml"))) as { jobs: Record<string, NightlyJob> }).jobs;
const nightlyJobs = () =>
  (yaml.load(readText(resolve(REPO_ROOT, ".github/workflows/nightly.yml"))) as { jobs: Record<string, NightlyJob> }).jobs;

/** Whether Stryker's mutate list selects `file`: a positive glob matches and no `!` glob does. */
function strykerMutates(mutate: string[], file: string): boolean {
  const excluded = mutate.filter((g) => g.startsWith("!")).map((g) => g.slice(1));
  return mutate.some((g) => !g.startsWith("!") && matchesGlob(file, g)) && !excluded.some((g) => matchesGlob(file, g));
}

interface NightlyJob {
  needs?: string[];
  steps?: { run?: string; if?: string }[];
}

/** The nightly job with a step that runs `command`, and that step's index. */
function jobRunning(jobs: Record<string, NightlyJob>, command: string): { name: string; job: NightlyJob; at: number } {
  for (const [name, job] of Object.entries(jobs)) {
    const at = job.steps?.findIndex((s) => s.run?.trim() === command) ?? -1;
    if (at >= 0) return { name, job, at };
  }
  throw new Error(`no nightly job runs ${command}`);
}

/** A coverage summary with one file per scope and a total, every metric at 100% unless set. */
function summaryWith(total: Partial<Record<Metric, number>>, scopes: Record<string, Partial<Record<Metric, number>>>): CoverageSummary {
  // Ten thousand units per metric, so a percentage with one decimal is exact.
  const entry = (pct: Partial<Record<Metric, number>>) =>
    Object.fromEntries(
      (["statements", "branches", "functions", "lines"] as Metric[]).map((m) => {
        const value = pct[m] ?? 100;
        return [m, { total: 10000, covered: Math.round(value * 100), pct: value }];
      })
    ) as CoverageSummary[string];
  const summary: CoverageSummary = { total: entry(total) };
  for (const [prefix, pct] of Object.entries(scopes)) summary[resolve(REPO_ROOT, prefix, "module.ts")] = entry(pct);
  return summary;
}

describeFeature(feature, ({ Rule }) => {
  const coverage = () => vitestConfig.test!.coverage as Coverage;
  const measured = (file: string) =>
    coverage().include.some((g) => matchesGlob(file, g)) && !coverage().exclude.some((g) => matchesGlob(file, g));

  // Shared state for the floor scenarios: floors in force, what was measured, what the check said.
  let floors: CoverageFloors;
  let summary: CoverageSummary;
  let mutationFloors: MutationFloors;
  let report: MutationReport;

  const allAtFloor = (f: CoverageFloors) =>
    summaryWith(
      f.global,
      Object.fromEntries(Object.entries(f.packages).map(([scope, v]) => [scope.slice(0, -"/**".length), v]))
    );

  const givenPackageFloor = (_ctx: unknown, scope: string, metric: string, floor: number) => {
    floors = recordedCoverageFloors();
    floors.packages[scope] = { ...floors.packages[scope], [METRIC_WORDS[metric] ?? metric]: floor };
    summary = allAtFloor(floors);
  };
  const measurePackage = (_ctx: unknown, metric: string, prefix: string, pct: number) => {
    const file = resolve(REPO_ROOT, prefix, "module.ts");
    const m = METRIC_WORDS[metric];
    summary[file] = { ...summary[file], [m]: { total: 10000, covered: Math.round(pct * 100), pct } };
  };
  const reports = (_ctx: unknown, finding: string) => {
    expect(coverageFloorFindings(summary, floors)).toContain(finding);
  };
  const configuration = () => {
    expect(coverage().include.length).toBeGreaterThan(0);
  };

  // Shared state for the nightly workflow scenarios.
  let jobs: Record<string, NightlyJob>;
  let mutationJob: string;
  const givenNightlyWorkflow = () => {
    jobs = nightlyJobs();
  };
  const hasJobRunning = (_ctx: unknown, command: string) => {
    mutationJob = jobRunning(jobs, command).name;
  };
  const reportFailsWithMutationJob = () => {
    const reportJob = jobs.report;
    expect(reportJob.needs).toContain(mutationJob);
    const failStep = reportJob.steps?.find((s) => s.run?.trim() === "exit 1");
    expect(failStep?.if).toContain(`needs.${mutationJob}.result == 'failure'`);
  };
  /** The run commands of the steps after `command` in its job, each with its `if`. */
  const stepsAfter = (command: string) => {
    const { job, at } = jobRunning(jobs, command);
    return job.steps!.slice(at + 1);
  };

  // Every TypeScript file of the packages (src/ without the SvelteKit apps), repo-relative.
  const packageFiles = () =>
    walk(resolve(REPO_ROOT, "src"), (name) => name.endsWith(".ts"))
      .map((file) => toPosix(file))
      .filter((file) => !/^src\/apps\/(?!cli\/)/.test(file));
  // Every package source file the coverage run measures, repo-relative.
  const packageSources = () => packageFiles().filter(measured);
  const nightlyStryker = () => {
    expect(nightlyStrykerConfig().testRunner).toBe("vitest");
  };

  Rule(
    "Tutors shall measure test coverage over every TypeScript source file under the packages and app source directories, including files that no test imports.",
    ({ RuleScenario }) => {
      RuleScenario("A module no test imports is inside the coverage measure", ({ Given, Then, And }) => {
        const isMeasured = (_ctx: unknown, file: string) => expect(measured(file), file).toBe(true);
        Given("the repository's coverage configuration", configuration);
        Then("the scaffolder source file {string} shall be measured", isMeasured);
        And("the time dashboard source file {string} shall be measured", isMeasured);
        And("the course package source file {string} shall be measured", isMeasured);
      });

      RuleScenario("Test files and generated files stay out of the measure", ({ Given, Then, And }) => {
        const notMeasured = (_ctx: unknown, file: string) => expect(measured(file), file).toBe(false);
        Given("the repository's coverage configuration", configuration);
        Then("the test file {string} shall not be measured", notMeasured);
        And("the generated file {string} shall not be measured", notMeasured);
        And("the declaration file {string} shall not be measured", notMeasured);
      });
    }
  );

  Rule(
    "If total or per-package test coverage falls below its recorded floor, then tutors shall fail the coverage check and name the scope and metric.",
    ({ RuleScenario }) => {
      RuleScenario("A package below its floor fails the check", ({ Given, When, Then }) => {
        Given("recorded coverage floors where {string} holds {word} at {number} percent", givenPackageFloor);
        When("the measured {word} coverage of {string} is {number} percent", measurePackage);
        Then("the coverage check shall report {string}", reports);
      });

      RuleScenario("The total below its floor fails the check", ({ Given, When, Then }) => {
        Given("recorded coverage floors where the total holds {word} at {number} percent", (_ctx, metric: string, floor: number) => {
          floors = recordedCoverageFloors();
          floors.global = { ...floors.global, [metric]: floor };
          summary = allAtFloor(floors);
        });
        When("the measured total {word} coverage is {number} percent", (_ctx, metric: string, pct: number) => {
          summary.total = { ...summary.total, [METRIC_WORDS[metric]]: { total: 10000, covered: Math.round(pct * 100), pct } };
        });
        Then("the coverage check shall report {string}", reports);
      });

      RuleScenario("The coverage run enforces the recorded floors", ({ Given, Then }) => {
        Given("the repository's coverage configuration", configuration);
        Then("its coverage thresholds shall equal the recorded coverage floors", () => {
          const recorded = recordedCoverageFloors();
          expect(coverage().thresholds).toEqual({ ...recorded.global, ...recorded.packages });
        });
      });
    }
  );

  Rule(
    "If measured test coverage is 2 or more points above its recorded floor, then tutors shall fail the coverage check until the floor is raised.",
    ({ RuleScenario }) => {
      RuleScenario("Coverage that rose past the margin demands a raised floor", ({ Given, When, Then }) => {
        Given("recorded coverage floors where {string} holds {word} at {number} percent", givenPackageFloor);
        When("the measured {word} coverage of {string} is {number} percent", measurePackage);
        Then("the coverage check shall report {string}", reports);
      });

      RuleScenario("Coverage within the margin passes", ({ Given, When, Then }) => {
        Given("recorded coverage floors where {string} holds {word} at {number} percent", givenPackageFloor);
        When("the measured {word} coverage of {string} is {number} percent", measurePackage);
        Then("the coverage check shall report nothing for {string}", (_ctx, scope: string) => {
          expect(coverageFloorFindings(summary, floors).filter((f) => f.includes(scope))).toEqual([]);
        });
      });

      RuleScenario("Updating the floors raises them and never lowers one", ({ Given, When, Then, And }) => {
        const update = () => {
          floors = raisedFloors(summary, floors);
        };
        const floorIs = (_ctx: unknown, metric: string, scope: string, expected: number) => {
          expect(floors.packages[scope][METRIC_WORDS[metric]]).toBe(expected);
        };
        Given("recorded coverage floors where {string} holds {word} at {number} percent", givenPackageFloor);
        When("the measured {word} coverage of {string} is {number} percent", measurePackage);
        And("the floors are updated from the measurement", update);
        Then("the {word} floor of {string} shall be {number}", floorIs);
        When("the measured {word} coverage of {string} later falls to {number} percent", measurePackage);
        And("the floors are updated again", update);
        Then("the {word} floor of {string} shall still be {number}", floorIs);
      });
    }
  );

  Rule(
    "When the nightly workflow runs, tutors shall run mutation testing and fail the nightly run if the mutation score is below the break threshold of 90 percent.",
    ({ RuleScenario }) => {
      RuleScenario("The nightly workflow runs mutation testing and its failure fails the night", ({ Given, Then, And }) => {
        Given("the nightly workflow", givenNightlyWorkflow);
        Then("it shall have a job that runs {string}", hasJobRunning);
        And("the job that reports the night shall fail when the mutation job fails", reportFailsWithMutationJob);
      });

      RuleScenario("Stryker breaks below 90 percent", ({ Given, Then, And }) => {
        Given("the Stryker configuration", () => {
          expect(strykerConfig().testRunner).toBe("vitest");
        });
        Then("its break threshold shall be at least {number}", (_ctx, minimum: number) => {
          expect(strykerConfig().thresholds.break).toBeGreaterThanOrEqual(minimum);
        });
        And("it shall write a JSON report", () => {
          expect(strykerConfig().reporters).toContain("json");
        });
      });
    }
  );

  Rule(
    "If a mutated module's mutation score is below its recorded floor, then tutors shall fail the mutation floor check and name the module.",
    ({ RuleScenario }) => {
      const givenFloor = (_ctx: unknown, floor: number, file: string) => {
        mutationFloors = { staleMargin: recordedMutationFloors().staleMargin, files: { [file]: floor } };
        report = { files: { [file]: { mutants: Array.from({ length: 100 }, () => ({ status: "Killed" })) } } };
        // Start at the floor exactly, so only the When step moves the score.
        report.files[file].mutants.splice(0, 100 - floor, ...Array.from({ length: 100 - floor }, () => ({ status: "Survived" })));
      };
      const strykerRun = (_ctx: unknown, killed: number, missed: number, file: string) => {
        report.files[file] = {
          mutants: [
            ...Array.from({ length: killed }, () => ({ status: "Killed" })),
            ...Array.from({ length: missed }, (_, i) => ({ status: i % 2 ? "Survived" : "NoCoverage" }))
          ]
        };
      };
      const mutationReports = (_ctx: unknown, finding: string) => {
        expect(mutationFloorFindings(report, mutationFloors)).toContain(finding);
      };

      RuleScenario("A module below its floor fails the check", ({ Given, When, Then }) => {
        Given("a recorded mutation floor of {number} percent for {string}", givenFloor);
        When("Stryker kills {number} and misses {number} of the mutants in {string}", strykerRun);
        Then("the mutation floor check shall report {string}", mutationReports);
      });

      RuleScenario("A module whose score rose past the margin demands a raised floor", ({ Given, When, Then }) => {
        Given("a recorded mutation floor of {number} percent for {string}", givenFloor);
        When("Stryker kills {number} and misses {number} of the mutants in {string}", strykerRun);
        Then("the mutation floor check shall report {string}", mutationReports);
      });

      RuleScenario("A mutated module with no floor fails the check", ({ Given, When, Then }) => {
        Given("a recorded mutation floor of {number} percent for {string}", givenFloor);
        When("Stryker kills {number} and misses {number} of the mutants in {string}", strykerRun);
        Then("the mutation floor check shall report {string}", mutationReports);
      });

      RuleScenario("Every module Stryker mutates has a recorded floor", ({ Given, Then }) => {
        Given("the Stryker configuration", () => {
          expect(strykerConfig().testRunner).toBe("vitest");
        });
        Then("every module it mutates shall have a recorded mutation floor", () => {
          const floored = Object.keys(recordedMutationFloors().files).sort(byCodeUnit);
          expect(floored).toEqual([...strykerConfig().mutate].sort(byCodeUnit));
        });
      });
    }
  );

  Rule(
    "Tutors shall load the mutation test run with the same workspace aliases and setup files as the main test run, so every test file it lists can reach the modules it mutates.",
    ({ RuleScenario }) => {
      const mutationTest = () => mutationConfig.test!;
      const mutationConfiguration = () => {
        expect(mutationTest().include?.length).toBeGreaterThan(0);
      };

      RuleScenario("The mutation run resolves the workspace the way the main run does", ({ Given, Then, And }) => {
        Given("the repository's coverage configuration", configuration);
        And("the mutation test configuration", mutationConfiguration);
        Then("the mutation run shall resolve the same workspace aliases as the main run", () => {
          expect(mutationConfig.resolve?.alias).toEqual(vitestConfig.resolve?.alias);
        });
        And("the mutation run shall load the same setup files as the main run", () => {
          expect(mutationTest().setupFiles).toEqual(vitestConfig.test!.setupFiles);
        });
      });

      RuleScenario("Every library suite the mutation run lists is one the main run also collects", ({ Given, Then }) => {
        Given("the mutation test configuration", mutationConfiguration);
        Then("every test file pattern it lists shall fall under the main run's test files", () => {
          const mainIncludes = vitestConfig.test!.include!;
          for (const pattern of mutationTest().include!) {
            const example = pattern.replace("**/*", "example");
            expect(mainIncludes.some((g) => matchesGlob(example, g)), pattern).toBe(true);
          }
        });
      });
    }
  );

  Rule(
    "When the nightly workflow runs, tutors shall mutation-test every TypeScript source file under the packages source directories against the unit, BDD and contract suites.",
    ({ RuleScenario }) => {
      const nightlyTest = () => nightlyMutationConfig.test!;
      const collects = (_ctx: unknown, file: string) => {
        const included = nightlyTest().include!.some((g) => matchesGlob(file, g));
        const excluded = nightlyTest().exclude!.some((g) => matchesGlob(file, g));
        expect(included && !excluded, file).toBe(true);
      };
      const mutated = (_ctx: unknown, file: string) => {
        expect(strykerMutates(nightlyStrykerConfig().mutate, file), file).toBe(true);
      };

      RuleScenario("The nightly workflow runs the comprehensive mutation run and its failure fails the night", ({ Given, Then, And }) => {
        Given("the nightly workflow", givenNightlyWorkflow);
        Then("it shall have a job that runs {string}", hasJobRunning);
        And("the job that reports the night shall fail when the mutation job fails", reportFailsWithMutationJob);
      });

      RuleScenario("Every package source file the coverage run measures is mutated", ({ Given, Then, And }) => {
        Given("the nightly Stryker configuration", nightlyStryker);
        Then("every package source file the coverage run measures shall be mutated", () => {
          const sources = packageSources();
          expect(sources.length).toBeGreaterThan(100);
          const missed = sources.filter((file) => !strykerMutates(nightlyStrykerConfig().mutate, file));
          expect(missed).toEqual([]);
        });
        And("the scaffolder source file {string} shall be mutated", mutated);
        And("the course service {string} shall be mutated", mutated);
      });

      RuleScenario("The comprehensive run collects the unit, BDD and contract suites", ({ Given, Then, And }) => {
        Given("the nightly mutation test configuration", () => {
          expect(nightlyTest().include?.length).toBeGreaterThan(0);
        });
        Then("it shall collect the unit test {string}", collects);
        And("it shall collect the BDD steps {string}", collects);
        And("it shall collect the contract test {string}", collects);
        And("the nightly run shall resolve the same workspace aliases and setup files as the main run", () => {
          expect(nightlyMutationConfig.resolve?.alias).toEqual(vitestConfig.resolve?.alias);
          expect(nightlyTest().setupFiles).toEqual(vitestConfig.test!.setupFiles);
        });
      });
    }
  );

  // Shared by the nightly floor scenarios (Rules 0117 and 0119): the floors in force and the nightly report.
  const givenNightlyFloor = (_ctx: unknown, floor: number, file: string) => {
    mutationFloors = { staleMargin: recordedNightlyFloors().staleMargin, files: { [file]: floor } };
    report = {
      files: {
        [file]: {
          mutants: [
            ...Array.from({ length: floor }, () => ({ status: "Killed" })),
            ...Array.from({ length: 100 - floor }, () => ({ status: "Survived" }))
          ]
        }
      }
    };
  };
  const nightlyRun = (_ctx: unknown, killed: number, missed: number, file: string) => {
    report.files[file] = {
      mutants: [
        ...Array.from({ length: killed }, () => ({ status: "Killed" })),
        ...Array.from({ length: missed }, (_, i) => ({ status: i % 2 ? "Survived" : "NoCoverage" }))
      ]
    };
  };
  const nightlyFailures = () => failingFindings(mutationFloorFindings(report, mutationFloors), "warn");
  const checksFloorsWith = (command: string) =>
    stepsAfter(command).find((s) => s.run?.includes("pnpm check:mutation-floors"))?.run ?? "";

  Rule(
    "If a module's score in the nightly mutation run is below its nightly floor or the module has no nightly floor, then tutors shall fail the nightly run and name the module.",
    ({ RuleScenario }) => {
      const failsWith = (_ctx: unknown, finding: string) => {
        expect(nightlyFailures()).toContain(finding);
      };

      RuleScenario("The nightly job checks every module against the nightly floors", ({ Given, Then }) => {
        Given("the nightly workflow", givenNightlyWorkflow);
        Then("the job that runs {string} shall check {string} against {string}", (_ctx, command: string, reportFile: string, floorsFile: string) => {
          const check = checksFloorsWith(command);
          expect(check).toContain(reportFile);
          expect(check).toContain(`--floors ${floorsFile}`);
          expect(resolve(REPO_ROOT, floorsFile)).toBe(NIGHTLY_MUTATION_FLOORS_PATH);
          expect(nightlyStrykerConfig().jsonReporter.fileName).toBe(reportFile);
        });
      });

      RuleScenario("A module below its nightly floor fails the night", ({ Given, When, Then }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        When("the nightly run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the nightly floor check shall fail with {string}", failsWith);
      });

      RuleScenario("A new library module without a nightly floor fails the night", ({ Given, When, Then }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        When("the nightly run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the nightly floor check shall fail with {string}", failsWith);
      });

      // A new module is caught at run time as unfloored; this catches a floor left behind by a
      // renamed or deleted module, which the run would report as unmeasured.
      RuleScenario("Every nightly floor names a package source file the nightly run mutates", ({ Given, Then }) => {
        Given("the nightly Stryker configuration", nightlyStryker);
        Then("every recorded nightly mutation floor shall name a package source file it mutates", () => {
          const floored = Object.keys(recordedNightlyFloors().files);
          expect(floored.length).toBeGreaterThan(50);
          const sources = new Set(packageSources().filter((file) => strykerMutates(nightlyStrykerConfig().mutate, file)));
          expect(floored.filter((file) => !sources.has(file))).toEqual([]);
        });
      });
    }
  );

  Rule(
    "If the nightly mutation run leaves any tracked file changed, then tutors shall fail the nightly run.",
    ({ RuleScenario }) => {
      RuleScenario("The nightly job proves the tree is clean after mutating in place", ({ Given, Then }) => {
        Given("the nightly workflow", givenNightlyWorkflow);
        Then("the job that runs {string} shall run {string} after it, even when it fails", (_ctx, command: string, clean: string) => {
          const step = stepsAfter(command).find((s) => s.run?.trim() === clean);
          expect(step, `no step runs ${clean} after ${command}`).toBeDefined();
          expect(step!.if).toContain("always()");
        });
      });

      RuleScenario("Stryker rewrites only the files it mutates", ({ Given, Then, And }) => {
        Given("the nightly Stryker configuration", nightlyStryker);
        Then("it shall mutate the source files in place", () => {
          expect(nightlyStrykerConfig().inPlace).toBe(true);
        });
        // In place, a mutated file's instrumented code would fail the strict type check in
        // tests/unit/types, so mutated files get @ts-nocheck (restored with them), and no others.
        And("it shall not add type-check suppressions to files it does not mutate", () => {
          const { disableTypeChecks, mutate } = nightlyStrykerConfig();
          expect(typeof disableTypeChecks).toBe("string");
          const files = packageFiles();
          const suppressed = files.filter((file) => matchesGlob(file, disableTypeChecks as string));
          expect(suppressed.length).toBeGreaterThan(50);
          expect(suppressed.filter((file) => !strykerMutates(mutate, file))).toEqual([]);
        });
      });
    }
  );

  Rule(
    "When a module's score in the nightly mutation run is 2 or more points above its nightly floor, tutors shall report the floor to raise in the nightly summary without failing the nightly run.",
    ({ RuleScenario }) => {
      RuleScenario("A module that rose past the margin is reported and the night passes", ({ Given, When, Then, And }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        When("the nightly run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the nightly summary shall report {string}", (_ctx, finding: string) => {
          const findings = mutationFloorFindings(report, mutationFloors);
          expect(mutationSummary(report, findings, "Nightly mutation")).toContain(`- ${finding}`);
        });
        And("the nightly floor check shall pass", () => {
          expect(nightlyFailures()).toEqual([]);
        });
      });

      RuleScenario("The nightly job warns on stale floors and writes the step summary", ({ Given, Then }) => {
        Given("the nightly workflow", givenNightlyWorkflow);
        Then("the job that runs {string} shall check floors with {string} and {string}", (_ctx, command: string, stale: string, summary: string) => {
          const check = checksFloorsWith(command);
          expect(check).toContain(stale);
          expect(check).toContain(`${summary} "$GITHUB_STEP_SUMMARY"`);
        });
      });
    }
  );

  // Rules 0618 and 0619: the nightly floors, held on a pull request by the modules it changes (tools/scripts/checks/mutation-pr.ts).
  let prModules: string[] = [];
  const prFindings = () => pullRequestFindings(report, mutationFloors, prModules);

  Rule(
    "If a pull request changes a library module whose mutation score on that pull request is below its nightly floor, or that has no nightly floor, then tutors shall fail the pull request and name the module.",
    ({ RuleScenario }) => {
      const changes = (_ctx: unknown, file: string) => {
        prModules = [file];
        // The report holds only what the pull request mutated.
        report = { files: {} };
      };
      const fails = (_ctx: unknown, finding: string) => {
        expect(pullRequestFailures(prFindings())).toContain(finding);
      };

      RuleScenario("A changed module below its nightly floor fails the pull request", ({ Given, And, When, Then }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        And("a pull request that changes {string}", changes);
        When("the pull request's mutation run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the pull request's mutation check shall fail with {string}", fails);
      });

      RuleScenario("A new library module without a nightly floor fails the pull request", ({ Given, And, When, Then }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        And("a pull request that changes {string}", changes);
        When("the pull request's mutation run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the pull request's mutation check shall fail with {string}", fails);
      });

      RuleScenario("A module that rose past its floor on a pull request passes and is reported", ({ Given, And, When, Then }) => {
        Given("a recorded nightly mutation floor of {number} percent for {string}", givenNightlyFloor);
        And("a pull request that changes {string}", changes);
        When("the pull request's mutation run kills {number} and misses {number} of the mutants in {string}", nightlyRun);
        Then("the pull request's mutation check shall pass", () => {
          expect(pullRequestFailures(prFindings())).toEqual([]);
        });
        And("it shall report {string}", (_ctx, finding: string) => {
          expect(prFindings()).toContain(finding);
        });
      });
    }
  );

  Rule(
    "When a pull request changes a library module, tutors shall mutate the library modules it changes, and only those, with the nightly mutation configuration.",
    ({ RuleScenario }) => {
      RuleScenario("Only the changed library modules are mutated", ({ Given, When, Then }) => {
        let changed: string[] = [];
        Given("the nightly Stryker configuration", nightlyStryker);
        When("a pull request changes {string}, {string}, {string} and {string}", (_ctx, a: string, b: string, c: string, d: string) => {
          changed = [a, b, c, d];
        });
        Then("the pull request's mutation run shall mutate only {string}", (_ctx, file: string) => {
          expect(changedModules(changed, nightlyStrykerConfig().mutate)).toEqual([file]);
        });
      });

      RuleScenario("The pull request workflow runs the changed-module mutation gate", ({ Given, Then, And }) => {
        let job: NightlyJob | undefined;
        let at = -1;
        Given("the pull request workflow", () => {
          expect(Object.keys(ciJobs()).length).toBeGreaterThan(0);
        });
        Then("a job shall run {string} and write the step summary", (_ctx, command: string) => {
          job = Object.values(ciJobs()).find((j) => (at = j.steps?.findIndex((s) => s.run?.trim().startsWith(`${command} `)) ?? -1) >= 0);
          expect(job, `no ci.yml job runs ${command}`).toBeDefined();
          expect(job!.steps![at].run).toContain('--summary "$GITHUB_STEP_SUMMARY"');
        });
        And("that job shall run {string} after it, even when it fails", (_ctx, clean: string) => {
          const step = job!.steps!.slice(at + 1).find((s) => s.run?.trim() === clean);
          expect(step, `no step runs ${clean}`).toBeDefined();
          expect(step!.if).toContain("always()");
        });
      });
    }
  );

  Rule(
    "Tutors shall run every Playwright suite with no retries, so that a test which passes only on a second attempt fails.",
    ({ RuleScenario }) => {
      RuleScenario("No Playwright configuration retries a failed test", ({ Given, Then }) => {
        let configs: string[] = [];
        Given("the repository's Playwright configurations", () => {
          configs = walk(REPO_ROOT, (name) => /^playwright(\.[\w-]+)?\.config\.ts$/.test(name))
            .map((file) => toPosix(file))
            .filter((file) => !file.includes("node_modules") && !file.startsWith("tests/suite-health/fixtures/"));
        });
        Then("each of {string}, {string}, {string}, {string}, {string} and {string} shall set retries to 0", (_ctx: unknown, ...files: string[]) => {
          // Every config in the repo is named, so a new one is held to the Rule too.
          expect([...configs].sort(byCodeUnit)).toEqual([...files].sort(byCodeUnit));
          for (const file of files) expect(readText(resolve(REPO_ROOT, file)), file).toMatch(/^[^\S\n\r\u2028\u2029]*retries:\s*0,/m);
        });
      });
    }
  );

  // Rule 0941: SonarCloud analysis from CI (.github/workflows/sonarcloud.yml and sonar-project.properties).
  Rule(
    "Where the SONAR_TOKEN secret is set, tutors shall analyse main with SonarCloud every Saturday, with the unit tests' LCOV coverage and with test code classified as tests.",
    ({ RuleScenario }) => {
      interface SonarStep {
        name?: string;
        id?: string;
        uses?: string;
        run?: string;
        if?: string;
        env?: Record<string, string>;
      }
      interface SonarJob {
        needs?: string | string[];
        if?: string;
        steps?: SonarStep[];
      }
      interface SonarWorkflow {
        on: { push?: { branches: string[] }; pull_request?: { branches: string[] }; schedule?: { cron: string }[]; workflow_dispatch?: unknown };
        jobs: Record<string, SonarJob>;
      }
      let sonar: SonarWorkflow;
      const theSonarWorkflow = () => {
        sonar = yaml.load(readText(resolve(REPO_ROOT, ".github/workflows/sonarcloud.yml"))) as SonarWorkflow;
        expect(Object.keys(sonar.jobs)).toEqual(["token", "analyse"]);
      };
      const sonarSettings = (): Record<string, string> =>
        Object.fromEntries(
          readText(resolve(REPO_ROOT, "sonar-project.properties"))
            .split(/\r?\n/)
            .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"))
            .map((line) => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()])
        );
      const globs = (value: string | undefined) => (value ?? "").split(",").map((g) => g.trim()).filter(Boolean);

      RuleScenario("With the secret, SonarCloud analyses main every Saturday with coverage", ({ Given, Then, And }) => {
        Given("the SonarCloud workflow", theSonarWorkflow);
        Then("it runs on a push to main, a pull request to main, {string} and by hand", (_ctx: unknown, cron: string) => {
          expect(sonar.on.push?.branches).toEqual(["main"]);
          expect(sonar.on.pull_request?.branches).toEqual(["main"]);
          expect(sonar.on.schedule).toEqual([{ cron }]);
          expect(cron.split(" ")[4]).toBe("6"); // Saturday
          expect("workflow_dispatch" in sonar.on).toBe(true);
          expect(Object.keys(sonar.on)).not.toContain("pull_request_target");
        });
        And("its analysis job runs {string} before the SonarCloud scan, pinned by commit SHA", (_ctx: unknown, command: string) => {
          const job = sonar.jobs.analyse!;
          expect(job.if).toBe("needs.token.outputs.present == 'true'");
          const steps = job.steps!;
          const tests = steps.findIndex((step) => step.run?.trim() === command);
          const scan = steps.findIndex((step) => step.uses?.startsWith("SonarSource/sonarqube-scan-action@"));
          expect(tests, `no step runs ${command}`).toBeGreaterThanOrEqual(0);
          expect(scan).toBeGreaterThan(tests);
          expect(steps[scan]!.uses).toMatch(/^SonarSource\/sonarqube-scan-action@[0-9a-f]{40}$/);
          expect(steps[scan]!.env?.SONAR_TOKEN).toBe("${{ secrets.SONAR_TOKEN }}");
        });
        And("the SonarCloud settings read the coverage from {string}, which the coverage run writes", (_ctx: unknown, lcov: string) => {
          const settings = sonarSettings();
          expect(settings["sonar.projectKey"]).toBe("tutors-sdk_tutors-mono-repo");
          expect(settings["sonar.organization"]).toBe("tutors-sdk");
          expect(settings["sonar.javascript.lcov.reportPaths"]).toBe(lcov);
          const coverage = vitestConfig.test!.coverage as Coverage & { reporter: string[]; reportsDirectory: string };
          expect(coverage.reporter).toContain("lcov");
          expect(`${coverage.reportsDirectory.replace(/^\.\//, "")}/lcov.info`).toBe(lcov);
        });
        And("the SonarCloud settings classify {string} and {string} as tests, not sources", (_ctx: unknown, ...files: string[]) => {
          const settings = sonarSettings();
          const tests = globs(settings["sonar.test.inclusions"]);
          const excluded = globs(settings["sonar.exclusions"]);
          for (const file of files) {
            expect(tests.some((g) => matchesGlob(file, g)), file).toBe(true);
            expect(excluded.some((g) => matchesGlob(file, g)), file).toBe(true);
          }
          // Product code stays a source.
          const source = "src/course/model/src/utils/lo-utils.ts";
          expect(tests.some((g) => matchesGlob(source, g)), source).toBe(false);
          expect(excluded.some((g) => matchesGlob(source, g)), source).toBe(false);
        });
      });

      RuleScenario("Without the secret, the run gives a notice and fails nothing", ({ Given, Then, And }) => {
        Given("the SonarCloud workflow", theSonarWorkflow);
        Then("its token job reads the token from the SONAR_TOKEN secret", () => {
          const check = sonar.jobs.token!.steps!.find((step) => step.id === "check");
          expect(check?.env?.SONAR_TOKEN).toBe("${{ secrets.SONAR_TOKEN }}");
        });
        And("with no token it gives a notice that names Automatic Analysis and skips the analysis job", () => {
          const run = sonar.jobs.token!.steps!.find((step) => step.id === "check")!.run!;
          expect(run).toContain("::notice title=SonarCloud analysis skipped::");
          expect(run).toContain("Automatic Analysis");
          expect(run).not.toMatch(/exit 1/);
          expect(sonar.jobs.analyse!.needs).toBe("token");
        });
        And("CI success does not need the SonarCloud analysis", () => {
          expect(Object.keys(ciJobs())).not.toContain("analyse");
          expect(ciJobs()["ci-success"]!.needs).not.toContain("analyse");
        });
      });
    }
  );
});
