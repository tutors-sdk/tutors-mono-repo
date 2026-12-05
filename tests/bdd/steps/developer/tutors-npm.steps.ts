import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { bundle, resolveImport } from "../../../../packages/npm/tutors/build.mjs";

const feature = await loadFeature("tests/bdd/features/developer/tutors-npm.feature");

interface NpmManifest {
  name: string;
  version: string;
  bin: Record<string, string>;
  files: string[];
  engines: { node: string };
  dependencies: Record<string, string>;
}

interface Bundled {
  imported: string[];
  missing: string[];
  unused: string[];
}

describeFeature(feature, ({ Rule }) => {
  let manifest = {} as NpmManifest;
  let bundled: Bundled = { imported: [], missing: [], unused: [] };
  let workflow = "";

  /** The text of one job in a workflow: from its `  <name>:` line to the next job at the same indent. */
  const job = (text: string, name: string) => {
    const start = text.indexOf(`\n  ${name}:\n`);
    expect(start, `job ${name}`).toBeGreaterThan(-1);
    const next = text.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/);
    return next === -1 ? text.slice(start) : text.slice(start, start + 1 + next);
  };

  Rule(
    "Tutors shall run the tutors program from its npm package under Node 22 or later, bundling the Tutors libraries it is made of and naming every other package the program imports as a dependency of that package.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenario("The package is the tutors program, at the program's version", ({ Given, Then, And }) => {
        Given("the tutors npm package", () => {
          manifest = JSON.parse(readFileSync("packages/npm/tutors/package.json", "utf8")) as NpmManifest;
        });
        Then("its name is {string} and its {string} command runs {string}", (_ctx, name: string, command: string, file: string) => {
          expect(manifest.name).toBe(name);
          expect(manifest.bin).toEqual({ [command]: file });
        });
        And("it needs Node {string} or later", (_ctx, major: string) => expect(manifest.engines.node).toBe(`>=${major}`));
        And("its version is the tutors program's version", () => {
          const program = JSON.parse(readFileSync("packages/jsr/tutors-cli/deno.json", "utf8")) as { version: string };
          expect(manifest.version).toBe(program.version);
        });
        And("it ships only the bundled program", () => expect(manifest.files).toEqual(["dist/tutors.mjs"]));
      });

      RuleScenario("Every package the program imports is a dependency", ({ When, Then, And }) => {
        When("the tutors npm package is bundled", async () => {
          const dir = mkdtempSync(join(tmpdir(), "tutors-npm-"));
          try {
            bundled = (await bundle(join(dir, "tutors.mjs"))) as Bundled;
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        });
        Then("the bundle imports no Tutors library and nothing from JSR", () => {
          expect(bundled.imported.length).toBeGreaterThan(0);
          for (const name of bundled.imported) expect(name).not.toMatch(/^(@tutors\/|jsr:|npm:)/);
        });
        And("every package it imports is in the package's dependencies", () => expect(bundled.missing).toEqual([]));
        And("every dependency is a package it imports", () => expect(bundled.unused).toEqual([]));
      });

      RuleScenarioOutline("Deno specifiers become their npm packages", ({ Given, Then }, variables) => {
        Given("how the bundler resolves an import", () => expect(resolveImport("@tutors/tutors-gen-lib").bundle).toMatch(/gen[\\/]src[\\/]tutors\.ts$/));
        Then("{string} is bundled as an import of {string}", () => expect(resolveImport(variables.specifier)).toEqual({ external: variables.npm }));
      });

      RuleScenario("CI packs the package, installs it with npm and builds a course as the generator does", ({ Given, Then, And }) => {
        let ci = "";
        Given("the CI workflow", () => {
          ci = job(readFileSync(".github/workflows/ci.yml", "utf8"), "tutors-npm");
        });
        Then("a job packs the tutors npm package and installs the packed file with npm", () => {
          expect(ci).toMatch(/npm pack --pack-destination/);
          expect(ci).toMatch(/tgz="\$RUNNER_TEMP\/pack\/tutors-/);
          expect(ci).toMatch(/npm install [^\n]*"\$tgz"/);
        });
        And("it builds the corpus course with the installed tutors and with deno run of the generator, and compares them", () => {
          expect(ci).toContain("packages/jsr/tutors/main.ts");
          expect(ci).toMatch(/\$tutors" build/);
          expect(ci).toContain("scripts/checks/platform-outputs.mjs compare");
        });
        And("it runs on Linux and on Windows, under Node 22 and the repository's Node", () => {
          expect(ci).toMatch(/os: \[ubuntu-latest, windows-latest\]/);
          expect(ci).toMatch(/node: \["22", "repo"\]/);
        });
      });
    }
  );

  Rule(
    "When a Tutors release is published, tutors shall publish the tutors npm package with npm provenance, through npm trusted publishing, unless npm already has that version.",
    ({ RuleScenario }) => {
      const read = () => {
        workflow = readFileSync(".github/workflows/npm-publish.yml", "utf8");
      };
      RuleScenario("A final release publishes, a candidate does not", ({ Given, Then, And }) => {
        Given("the npm publish workflow", read);
        Then("it runs when a release is published, and by hand", () => {
          expect(workflow).toMatch(/release:\n\s+types: \[published\]/);
          expect(workflow).toContain("workflow_dispatch:");
        });
        And("it publishes only for a final release, never a prerelease", () => {
          expect(workflow).toContain("!github.event.release.prerelease");
        });
      });
      RuleScenario("No npm token is stored", ({ Given, Then, And }) => {
        Given("the npm publish workflow", read);
        Then("the publish job may request an OIDC token", () => expect(workflow).toMatch(/id-token: write/));
        And("it publishes with provenance", () => expect(workflow).toMatch(/npm publish [^\n]*--provenance/));
        And("it names no npm token secret", () => expect(workflow).not.toMatch(/NPM_TOKEN|NODE_AUTH_TOKEN|secrets\./));
      });
      RuleScenario("A version npm already has is not published again", ({ Given, Then, And }) => {
        Given("the npm publish workflow", read);
        Then("it asks npm for the package's version before publishing", () => {
          const view = workflow.indexOf("npm view");
          expect(view).toBeGreaterThan(-1);
          expect(view).toBeLessThan(workflow.indexOf("npm publish"));
        });
        And("after publishing it installs that version from the registry and runs it", () => {
          const after = workflow.slice(workflow.indexOf("npm publish"));
          expect(after).toMatch(/npx --yes "tutors@\$VERSION" --version/);
        });
      });
    }
  );
});
