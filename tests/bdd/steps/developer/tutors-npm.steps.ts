import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { bundle } from "../../../../src/apps/cli/npm/tutors/build.mjs";
import { trackedFiles } from "../../../../tools/scripts/checks/completeness.ts";
import { NODE_PACKAGES } from "../../../../tools/scripts/lib/layout.mjs";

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

  // Bundled beside the package (dist/ is ignored), so the bundle's npm imports resolve from its node_modules.
  const bundleDir = resolve("src/apps/cli/npm/tutors/dist/bdd");
  const binFile = join(bundleDir, "bin.mjs");
  let bundling: Promise<Bundled> | undefined;
  const bundleOnce = async () => {
    bundling ??= bundle(bundleDir) as Promise<Bundled>;
    bundled = await bundling;
  };

  /** The text of one job in a workflow: from its `  <name>:` line to the next job at the same indent. */
  const job = (text: string, name: string) => {
    const start = text.indexOf(`\n  ${name}:\n`);
    expect(start, `job ${name}`).toBeGreaterThan(-1);
    const next = text.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/);
    return next === -1 ? text.slice(start) : text.slice(start, start + 1 + next);
  };

  Rule(
    "Tutors shall run the tutors program from its npm package under Node 22 or later, bundling the Tutors libraries it is made of and naming every other package the program imports as a dependency of that package.",
    ({ RuleScenario }) => {
      RuleScenario("The package is the tutors program, at the program's version", ({ Given, Then, And }) => {
        Given("the tutors npm package", () => {
          manifest = JSON.parse(readFileSync("src/apps/cli/npm/tutors/package.json", "utf8")) as NpmManifest;
        });
        Then("its name is {string} and its {string} command runs {string}", (_ctx, name: string, command: string, file: string) => {
          expect(manifest.name).toBe(name);
          expect(manifest.bin).toEqual({ [command]: file });
        });
        And("it needs Node {string} or later", (_ctx, major: string) => expect(manifest.engines.node).toBe(`>=${major}`));
        And("its version is the tutors program's version", () => {
          const program = JSON.parse(readFileSync("src/apps/cli/package.json", "utf8")) as { version: string };
          expect(manifest.version).toBe(program.version);
        });
        And("it ships only the bundled program", () => expect(manifest.files).toEqual(["dist/tutors.mjs", "dist/bin.mjs"]));
      });

      RuleScenario("Every package the program imports is a dependency", ({ When, Then, And }) => {
        When("the tutors npm package is bundled", bundleOnce);
        Then("the bundle imports no Tutors library and nothing from JSR", () => {
          expect(bundled.imported.length).toBeGreaterThan(0);
          for (const name of bundled.imported) expect(name).not.toMatch(/^(@tutors\/|jsr:|npm:)/);
        });
        And("every package it imports is in the package's dependencies", () => expect(bundled.missing).toEqual([]));
        And("every dependency is a package it imports", () => expect(bundled.unused).toEqual([]));
      });

      RuleScenario("tutors create asks its questions under Node", ({ Given, When, Then, And }) => {
        let folder = "";
        Given("the tutors npm package is bundled", bundleOnce);
        When('"tutors create" is run under Node in an empty folder with a course name and the default for every other answer', () => {
          folder = mkdtempSync(join(tmpdir(), "tutors-create-"));
          // The course name, then Enter for each later question: the default.
          const run = spawnSync(process.execPath, [binFile, "create"], { cwd: folder, input: "Web Development\n" + "\n".repeat(12), encoding: "utf8" });
          expect(run.stderr).not.toMatch(/ReferenceError/);
          expect(run.status).toBe(0);
        });
        Then("it makes the course in a folder named for the course", () => expect(existsSync(join(folder, "web-development"))).toBe(true));
        And("the folder has a course.md", () => {
          expect(existsSync(join(folder, "web-development", "course.md"))).toBe(true);
          rmSync(folder, { recursive: true, force: true });
        });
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
        And("it builds the corpus course with the installed tutors and with the generator run from source, and compares them", () => {
          expect(ci).toMatch(/tsx\/dist\/cli\.mjs" "\$repo\/src\/course\/generator\/tutors\/main\.ts"/);
          expect(ci).toMatch(/\$tutors" build/);
          expect(ci).toContain("tools/scripts/checks/platform-outputs.mjs compare");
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
      RuleScenario("A run by hand publishes only a published final release's tag", ({ Given, Then, And }) => {
        Given("the npm publish workflow", read);
        Then("a run by hand names a tag, and the job refuses one that is not a published final GitHub Release", () => {
          expect(workflow).toMatch(/workflow_dispatch:\n\s+inputs:\n\s+tag:/);
          expect(workflow).toContain("TAG: ${{ github.event.release.tag_name || inputs.tag }}");
          expect(workflow).toContain('releases/tags/$TAG" --jq .prerelease');
          expect(workflow).toContain('[[ "$TAG" =~ ^v[0-9]+\\.[0-9]+\\.[0-9]+$ ]]');
        });
        And("it checks out that tag, never the branch the run was started from", () => {
          expect(workflow).toContain("ref: refs/tags/${{ steps.tag.outputs.tag }}");
          expect(workflow).toContain("ref: refs/tags/${{ needs.publish.outputs.tag }}");
          expect(workflow.match(/uses: actions\/checkout@/g)?.length).toBe(2);
        });
        And("the publish job runs in the {string} environment, where maintainers can require an approval", (_ctx, name: string) => {
          expect(workflow.match(new RegExp(`\\n {4}environment: ${name}\\n`, "g"))?.length).toBe(2);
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
  Rule(
    "Tutors shall build, test and release its course tools with Node alone, with no Deno configuration, no npm: or jsr: import in their sources, and Deno set up only to publish the JSR forwarding packages.",
    ({ RuleScenario }) => {
      let files: string[] = [];
      RuleScenario("No Deno configuration is left", ({ Given, Then }) => {
        Given("the repository's tracked files", () => {
          files = trackedFiles();
        });
        Then("none is a deno.json, deno.lock or .dvmrc outside tools/jsr-forward", () => {
          const deno = files.filter((file) => /(^|\/)(deno\.jsonc?|deno\.lock|\.dvmrc)$/.test(file) && !file.startsWith("tools/jsr-forward/"));
          expect(deno).toEqual([]);
        });
      });
      RuleScenario("The course tools import packages by their npm names", ({ Given, Then }) => {
        Given("the sources of the Node packages", () => {
          files = trackedFiles().filter((file) => NODE_PACKAGES.some((dir) => file.startsWith(`${dir}/`)) && /\.(ts|mts|js|mjs)$/.test(file));
          expect(files.length).toBeGreaterThan(50);
        });
        Then('none imports an "npm:" or "jsr:" specifier', () => {
          const offenders = files.filter((file) => /(?:from\s+|import\s*\(\s*)["'](?:npm|jsr):/.test(readFileSync(file, "utf8")));
          expect(offenders).toEqual([]);
        });
      });
      RuleScenario("Only the JSR forwarding job sets up Deno", ({ Given, Then }) => {
        let texts: Record<string, string> = {};
        Given("every workflow and action in the repository", () => {
          const workflows = readdirSync(".github/workflows").map((name) => `.github/workflows/${name}`);
          const actions = readdirSync(".github/actions").map((name) => `.github/actions/${name}/action.yml`).filter((file) => existsSync(file));
          texts = Object.fromEntries([...workflows, ...actions].map((file) => [file, readFileSync(file, "utf8")]));
        });
        Then("only the npm publish workflow's JSR job sets up Deno", () => {
          const using = Object.entries(texts)
            .filter(([, text]) => text.includes("denoland/setup-deno"))
            .map(([file]) => file);
          expect(using).toEqual([".github/workflows/npm-publish.yml"]);
          const npm = texts[".github/workflows/npm-publish.yml"]!;
          expect(npm.indexOf("denoland/setup-deno")).toBeGreaterThan(npm.indexOf("\n  jsr-forward:\n"));
        });
      });
    }
  );
});
