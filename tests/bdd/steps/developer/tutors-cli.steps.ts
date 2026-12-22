import { readFileSync } from "node:fs";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { commandFor, usage, type Command } from "../../../../src/apps/cli/src/commands.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/developer/tutors-cli.feature");

describeFeature(feature, ({ Rule }) => {
  let command: Command = { kind: "help" };
  let targets: Record<string, string> = {};
  let workflow = "";

  const given = (_ctx: unknown, args: string) => {
    command = commandFor(args.split(" ").filter(Boolean));
  };
  const runs = (_ctx: unknown, kind: string) => expect(command.kind).toBe(kind);

  Rule(
    "Tutors shall run the generator for tutors build, tutors-lite for tutors website, and tutors-create for tutors validate, tutors import and tutors create, passing every later argument to the command.",
    ({ RuleScenarioOutline, RuleScenario }) => {
      RuleScenarioOutline("Each command names its package's work", ({ When, Then, And }, variables) => {
        When("the tutors program is given {string}", () => given(undefined, variables.args));
        Then("it runs the {string} command", () => runs(undefined, variables.command));
        And("it passes {string} to the command", () => {
          const args = "args" in command ? command.args : [];
          expect(args.join(" ")).toBe(variables.rest);
        });
      });
      RuleScenario("The version names what is inside", ({ When, Then }) => {
        When("the tutors program is given {string}", given);
        Then("it runs the {string} command", runs);
      });
      RuleScenario("An unknown command shows the usage", ({ When, Then, And }) => {
        When("the tutors program is given {string}", given);
        Then("it shows the usage, naming {string} as unknown", (_ctx, name: string) => expect(command).toEqual({ kind: "help", unknown: name }));
        And("the usage lists build, website, validate, import and create", () => {
          for (const name of ["build", "website", "validate", "import", "create"]) expect(usage).toMatch(new RegExp(`^  ${name} `, "m"));
        });
      });
    }
  );

  Rule(
    "When a Tutors release is published, tutors shall attach the tutors program as a Node single executable for each target in src/apps/cli/targets.json, with tutors-<version>.SHA256SUMS, a sums file of every file it attaches.",
    ({ RuleScenario }) => {
      RuleScenario("Windows x64 is a target, with an .exe name", ({ Given, Then, And }) => {
        Given("the targets the tutors program is compiled for", () => {
          targets = JSON.parse(readFileSync("src/apps/cli/targets.json", "utf8")) as Record<string, string>;
        });
        Then("{string} is a target named {string}", (_ctx, target: string, name: string) => expect(targets[target]).toBe(name));
        And("every target's file name starts with {string} and names its target", (_ctx, prefix: string) => {
          for (const [target, name] of Object.entries(targets)) expect(name.replace(/\.exe$/, "")).toBe(`${prefix}${target}`);
        });
      });
      RuleScenario("The release workflow compiles each target and sums the files", ({ Given, Then, And }) => {
        Given("the tutors program release workflow", () => {
          workflow = readFileSync(".github/workflows/tutors-cli-release.yml", "utf8");
        });
        Then("it builds every key of targets.json as a Node single executable, into the official Node for that target", () => {
          const targets = JSON.parse(readFileSync("src/apps/cli/targets.json", "utf8")) as Record<string, string>;
          const built = [...workflow.matchAll(/^(?:[^\S\n\r\u2028\u2029]+|(?<=^[^\S\n\r\u2028\u2029]*[\n\r\u2028\u2029]))targets: (.+)$/gm)].flatMap((m) => m[1]!.trim().split(/\s+/));
          expect(built.sort(byCodeUnit)).toEqual(Object.keys(targets).sort(byCodeUnit));
          expect(workflow).toMatch(/node tools\/scripts\/release\/tutors-program\.mjs dist --target "\$target" --official-node/);
          expect(readFileSync("tools/scripts/release/tutors-program.mjs", "utf8")).toContain('"--build-sea"');
        });
        And("it signs each macOS executable", () => {
          expect(workflow).toMatch(/codesign --sign - --force "\$file"/);
          expect(workflow).toContain("dist/tutors-*-apple-darwin");
        });
        And("it writes and checks its sums file, named for the version, before attaching the files", () => {
          expect(workflow).toContain('sums="tutors-${TAG#v}.SHA256SUMS"');
          const sums = workflow.indexOf('sha256sum -c "$sums"');
          expect(sums).toBeGreaterThan(-1);
          expect(sums).toBeLessThan(workflow.indexOf("gh release upload"));
        });
        And("the release assets workflow calls it for the release's tag", () => {
          const assets = readFileSync(".github/workflows/release-assets.yml", "utf8");
          expect(assets).toContain("uses: ./.github/workflows/tutors-cli-release.yml");
        });
      });
    }
  );
});
