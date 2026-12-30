import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";
import { readSite, writeSite } from "../../../../tools/scripts/docs-site.ts";
import type { ApiModule } from "../../../../tools/scripts/docs-site/pages.ts";
import { readWorkspace } from "../../../../tools/scripts/docs-site/workspace.ts";

const feature = await loadFeature("tests/bdd/features/developer/api-site.feature");

interface Workflow {
  on: { push: { branches: string[] }; pull_request: unknown };
  permissions: Record<string, string>;
  jobs: Record<string, { if?: string; needs?: string; permissions: Record<string, string>; outputs?: Record<string, string>; steps: { id?: string; if?: string; run?: string }[] }>;
}

const EXAMPLE: Record<string, string> = {
  "package.json": JSON.stringify({ version: "1.2.3" }),
  "src/platform/greeting/package.json": JSON.stringify({ name: "@tutors/greeting", description: "Greets people", exports: { ".": "./src/index.ts" } }),
  "src/platform/greeting/src/index.ts": "/** Says hello to someone. */\nexport const greet = (name: string): string => `Hello ${name}`;\n",
  "src/ui/cards/package.json": JSON.stringify({ name: "@tutors/cards", exports: { "./layout/*": "./src/layout/*" }, dependencies: { "@tutors/greeting": "workspace:*" } }),
  "src/ui/cards/src/layout/Card.svelte": `<script lang="ts">
  interface Props {
    /** What the card is called. */
    title: string;
    size?: "small" | "large";
  }
  let { title, size = "small" }: Props = $props();
</script>
<h2 class={size}>{title}</h2>
`,
  "src/apps/demo/package.json": JSON.stringify({ name: "tutors-demo", description: "A demo" }),
  "src/apps/demo/src/routes/(data)/api/things/[id]/+server.ts":
    "/** One thing, read or replaced. */\nexport const GET = () => new Response();\nexport const PUT = () => new Response();\n"
};
const GREET_PAGE = "api/greeting/functions/greet.md";

describeFeature(feature, ({ Rule, AfterEachScenario }) => {
  let root = "";
  let content = "";
  let failure = "";

  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const example = () => {
    root = mkdtempSync(join(tmpdir(), "api-site-"));
    content = join(root, "site/content");
    for (const [file, text] of Object.entries(EXAMPLE)) put(file, text);
    put(`site/content/${GREET_PAGE}`, "# Function: greet()\n\nSays hello to someone.\n");
  };
  const build = () => {
    const modules: ApiModule[] = [
      {
        module: "greeting",
        specifier: "@tutors/greeting",
        file: "src/platform/greeting/src/index.ts",
        summary: "",
        exports: [
          {
            name: "greet",
            kind: "function",
            signature: "greet(name: string): string",
            summary: "Says hello to someone.",
            source: "src/platform/greeting/src/index.ts:2",
            page: "greeting/functions/greet.md"
          }
        ]
      }
    ];
    try {
      writeSite(readSite(root, readWorkspace(root), modules, { commit: "abc1234", url: "https://example.org/docs/" }), join(root, "site"));
    } catch (error) {
      failure = String(error);
    }
  };
  const page = (file: string) => {
    expect(failure).toBe("");
    return readFileSync(join(content, file), "utf8");
  };
  const packagePage = (name: string) => page(`api/${name.replace("@tutors/", "")}/index.md`);
  const published = (file: string) => {
    expect(failure).toBe("");
    return readFileSync(join(content, "public", file), "utf8");
  };

  AfterEachScenario(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = "";
    failure = "";
  });

  Rule(
    "Tutors shall give every name a library package exports a page on the API site with its import, and list it on its package's page with its signature, its comment and a link to that page.",
    ({ RuleScenario }) => {
      RuleScenario("An exported function is on its own page and its package's", ({ Given, When, Then, And }) => {
        Given("the example repository", example);
        When("the API site is written", build);
        Then("the page of {string} shows how to import it from {string}", (_ctx: unknown, name: string, specifier: string) =>
          expect(page(GREET_PAGE)).toContain(`import { ${name} } from "${specifier}";`)
        );
        And("the page of {string} links {string} with {string} and {string}", (_ctx: unknown, pkg: string, name: string, comment: string, signature: string) =>
          expect(packagePage(pkg)).toContain(`| [${name}](./functions/${name}.md) | ${comment}<br>\`${signature}\` |`)
        );
      });
      RuleScenario("A name TypeDoc wrote no page for stops the build", ({ Given, When, Then, And }) => {
        Given("the example repository", example);
        And("TypeDoc wrote no page for {string}", () => rmSync(join(content, GREET_PAGE)));
        When("the API site is written", build);
        Then("the build fails naming {string}", (_ctx: unknown, name: string) => expect(failure).toContain(name));
      });
    }
  );

  Rule(
    "When a package, a component or a route is added to the workspace, Tutors shall include it in the next build of the API site without a list being edited.",
    ({ RuleScenario }) => {
      RuleScenario("A new package appears with what it uses", ({ Given, When, Then, And }) => {
        Given("the example repository", example);
        When("a package {string} that uses {string} is added to {string}", (_ctx: unknown, name: string, used: string, folder: string) =>
          put(`${folder}/package.json`, JSON.stringify({ name, dependencies: { [used]: "workspace:*" } }))
        );
        And("the API site is written", build);
        Then("the home page links {string}", (_ctx: unknown, name: string) => expect(page("index.md")).toContain(`[${name}](./api/${name.replace("@tutors/", "")}/index.md)`));
        And("the page of {string} says it is used by {string} and {string}", (_ctx: unknown, pkg: string, first: string, second: string) =>
          expect(packagePage(pkg)).toMatch(new RegExp(`^- \\*\\*Used by:\\*\\* \\[${first}\\]\\([^)]+\\), \\[${second}\\]\\([^)]+\\)$`, "m"))
        );
      });
      RuleScenario("A component is listed with its props, and an endpoint with its methods", ({ Given, When, Then, And }) => {
        Given("the example repository", example);
        When("the API site is written", build);
        Then("the page of the component {string} lists the required prop {string} as {string}", (_ctx: unknown, name: string, prop: string, description: string) =>
          expect(page(`api/cards/layout/${name}.md`)).toContain(`| \`${prop}\` | \`string\` | yes |  | ${description} |`)
        );
        And("it lists the optional prop {string} with its type and its default", (_ctx: unknown, prop: string) =>
          expect(page("api/cards/layout/Card.md")).toContain(`| \`${prop}\` | \`"small" \\| "large"\` | no | \`"small"\` |  |`)
        );
        And("the page of the app {string} lists {string} answering {string} with {string}", (_ctx: unknown, app: string, route: string, methods: string, description: string) =>
          expect(page(`api/apps/${app}/index.md`)).toContain(`| \`${route}\` | ${methods} | ${description} |`)
        );
      });
    }
  );

  Rule(
    "Tutors shall publish with the API site an llms.txt that links every package's page as markdown, and a map.json that holds every exported name with its import, signature, comment and source line.",
    ({ RuleScenario }) => {
      RuleScenario("llms.txt links every package", ({ Given, When, Then }) => {
        Given("the example repository", example);
        When("the API site is written", build);
        Then("llms.txt links {string}, {string} and {string} under {string}", (_ctx: unknown, library: string, components: string, app: string, url: string) => {
          for (const file of [library, components, app]) {
            expect(published("llms.txt")).toContain(`](${url}${file})`);
            expect(existsSync(join(content, file))).toBe(true);
          }
        });
      });
      RuleScenario("map.json holds an exported name", ({ Given, When, Then }) => {
        Given("the example repository", example);
        When("the API site is written", build);
        Then("map.json says {string} is imported from {string} and defined at {string}", (_ctx: unknown, name: string, specifier: string, source: string) => {
          const map = JSON.parse(published("map.json")) as { packages: { exports: { name: string }[] }[] };
          expect(map.packages.flatMap((pkg) => pkg.exports).find((entry) => entry.name === name)).toMatchObject({
            import: `import { ${name} } from "${specifier}"`,
            source,
            signature: "greet(name: string): string",
            summary: "Says hello to someone."
          });
        });
      });
    }
  );

  const workflow = yaml.load(readFileSync(join(REPO_ROOT, ".github/workflows/docs-site.yml"), "utf8")) as Workflow;
  const pagesStep = workflow.jobs.build.steps.find((step) => step.id === "pages");

  Rule("When a commit reaches main, Tutors shall build the API site from it and publish it to GitHub Pages.", ({ RuleScenario }) => {
    RuleScenario("Only main is published", ({ Given, Then, And }) => {
      Given("the API site's workflow", () => expect(Object.keys(workflow.jobs)).toEqual(["build", "publish"]));
      Then("it runs on a push to {string} and on a pull request", (_ctx: unknown, branch: string) => {
        expect(workflow.on.push.branches).toEqual([branch]);
        expect(workflow.on.pull_request).toBeDefined();
      });
      And("the publish job needs the build job to say that Pages is on", () => {
        expect(workflow.jobs.publish).toMatchObject({ needs: "build", if: "needs.build.outputs.pages == 'true'" });
        expect(workflow.jobs.build.outputs?.pages).toBe("${{ steps.pages.outputs.on }}");
      });
      And("the build job asks whether Pages is on only for {string} outside a pull request", (_ctx: unknown, ref: string) =>
        expect(pagesStep?.if).toBe(`github.ref == '${ref}' && github.event_name != 'pull_request'`)
      );
      And("only the publish job may write to Pages", () => {
        expect(workflow.permissions).toEqual({});
        expect(workflow.jobs.build.permissions).toEqual({ contents: "read" });
        expect(workflow.jobs.publish.permissions).toEqual({ pages: "write", "id-token": "write" });
      });
    });
  });

  Rule("If GitHub Pages is not switched on, then Tutors shall skip the publication with a notice that names the setting, and pass.", ({ RuleScenario }) => {
    let output = "";
    let log = "";
    const answers = (_ctx: unknown, on: string) => {
      root = mkdtempSync(join(tmpdir(), "api-site-pages-"));
      writeFileSync(join(root, "gh"), `#!/bin/sh\necho ${on}\n`, { mode: 0o755 });
    };
    const ask = () => {
      const files = { GITHUB_OUTPUT: join(root, "output"), GITHUB_STEP_SUMMARY: join(root, "summary") };
      const env = { ...process.env, ...files, GITHUB_REPOSITORY: "tutors-sdk/tutors-mono-repo", PATH: `${root}${delimiter}${process.env.PATH}` };
      log = execFileSync("bash", ["-e", "-c", pagesStep?.run ?? "exit 1"], { encoding: "utf8", env }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own bash
      output = readFileSync(files.GITHUB_OUTPUT, "utf8");
    };
    const tells = (_ctx: unknown, line: string) => expect(output.trim()).toBe(line);

    RuleScenario("The notice names the setting", ({ Given, When, Then, And }) => {
      Given("GitHub answers that the repository's Pages is {string}", answers);
      When("the workflow asks whether Pages is on", ask);
      Then("the step passes and tells the publish job {string}", tells);
      And("the notice says {string}", (_ctx: unknown, setting: string) => expect(log).toMatch(new RegExp(`^::notice .*${setting}`)));
    });
    RuleScenario("Nothing is said once Pages is on", ({ Given, When, Then, And }) => {
      Given("GitHub answers that the repository's Pages is {string}", answers);
      When("the workflow asks whether Pages is on", ask);
      Then("the step passes and tells the publish job {string}", tells);
      And("there is no notice", () => expect(log).toBe(""));
    });
  });
});
