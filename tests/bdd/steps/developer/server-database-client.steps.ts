import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";
import { checkArchitecture, type ArchitectureViolation } from "../../../../tools/scripts/checks/architecture.ts";
import { REPO_ROOT, readText } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/developer/server-database-client.feature");

// The check reads every module under src/.
vi.setConfig({ testTimeout: 120_000 });

const FIXTURE = "tests/architecture/fixtures/workspace";

describeFeature(feature, ({ Rule }) => {
  let check: () => Promise<ArchitectureViolation[]>;
  let violations: ArchitectureViolation[];
  const checkRuns = async () => {
    violations = await check();
  };

  Rule("Tutors shall construct server-side database clients in one factory module.", ({ RuleScenario }) => {
    RuleScenario("No other server module builds a client", ({ Given, When, Then }) => {
      Given("the repository's product code", () => {
        check = () => checkArchitecture(["src"]);
      });
      When("the architecture check runs", checkRuns);
      Then("it shall report no {string} violation", (_ctx, rule: string) => {
        expect(violations.filter((violation) => violation.rule === rule)).toEqual([]);
      });
    });
  });

  Rule("When a module outside the server client factory calls the database client constructor, tutors shall fail the architecture check.", ({ RuleScenario }) => {
    RuleScenario("A server module that builds its own client is reported", ({ Given, When, Then, And }) => {
      Given("a workspace whose module {string} builds its own database client", (_ctx, module: string) => {
        expect(readText(`${FIXTURE}/${module}`)).toContain("createClient");
        const baseDir = resolve(REPO_ROOT, FIXTURE);
        check = () =>
          checkArchitecture(["src/apps/reader/src/lib/server"], {
            baseDir,
            alias: { "@supabase/supabase-js": resolve(baseDir, "external/@supabase/supabase-js/index.ts") }
          });
      });
      When("the architecture check runs", checkRuns);
      Then("it shall report {string} as a {string} violation", (_ctx, module: string, rule: string) => {
        expect(violations.filter((violation) => violation.from === module).map((violation) => violation.rule)).toContain(rule);
      });
      And("it shall not report the factory {string}", (_ctx, module: string) => {
        expect(violations.filter((violation) => violation.from === module)).toEqual([]);
      });
    });
  });
});
