import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import type { LabResult } from "../../../../src/course/lab-check/src/check.ts";
import { runLabCheck } from "../../../../src/course/lab-check/src/cli.ts";
import { localMachine } from "../../../../src/course/lab-check/src/machine.ts";
import type { Project } from "../../../../src/course/lab-check/src/project.ts";
import { folderOf, pretendMachine, type Pretend, type Reply } from "../../../support/pretend-machine.ts";

const feature = await loadFeature("tests/bdd/features/instructor/lab-check.feature");

const block = (lang: string, code: string) => `~~~${lang}\n${code}\n~~~\n`;
const siteNotes = (dependencies = "{}") => [
  "# A small site\n",
  "## package.json\n",
  block("json", `{\n  "scripts": { "start": "node server.js" },\n  "dependencies": ${dependencies}\n}`),
  "## server.js\n",
  block("javascript", 'import http from "node:http";\nhttp.createServer(site).listen(3000);'),
  "Install and start it:\n",
  block("bash", "npm install\nnpm start")
];

describeFeature(feature, ({ Rule, BeforeEachScenario }) => {
  let root = "";
  let notes: string[] = [];
  let pages: Record<string, Reply | string> = {};
  let pretend: Pretend = {};
  let out = "";
  let err = "";
  let status = -1;
  let ran: string[] = [];
  let labs: LabResult[] = [];

  BeforeEachScenario(() => {
    notes = [];
    pages = { "/": '<a href="/about">About</a>', "/about": "About us" };
    pretend = {
      app:
        () =>
        ({ path }) =>
          pages[path] ?? { status: 404 }
    };
    [out, err, status] = ["", "", -1];
    [ran, labs] = [[], []];
  });

  const lab = () => {
    notes = siteNotes();
  };
  const failingPage = (_ctx: unknown, message: string) => {
    pages["/about"] = { status: 500, prints: message };
  };
  const run = async (_ctx: unknown, flags = "") => {
    root = folderOf({ "course.md": "# Web\n", ...(notes.length ? { "topic-1/book-1/01.md": notes.join("\n") } : {}) });
    const reports = folderOf();
    const machine = pretendMachine(pretend);
    status = await runLabCheck([root, "--out", reports, ...flags.split(" ").filter(Boolean)], {
      out: (text) => (out += text),
      err: (text) => (err += text),
      platform: "linux",
      machine: () => machine
    });
    ran = machine.ran;
    if (readdirSync(reports).includes("report.json")) labs = JSON.parse(readFileSync(join(reports, "report.json"), "utf8")).labs;
  };
  const runWith = (ctx: unknown, flags: string) => run(ctx, flags);
  const includes = (_ctx: unknown, text: string) => expect(out).toContain(text);
  const exits = (_ctx: unknown, code: number) => expect(status).toBe(code);
  const partly = (_ctx: unknown, reason: string) => {
    expect(labs[0].verdict).toBe("partly");
    expect(labs[0].partly).toContain(reason);
  };
  const saysTitle = (_ctx: unknown, title: string) => expect(labs[0].faults.map((fault) => fault.title)).toEqual([title]);
  const nothingRan = () => expect(ran).toEqual([]);

  Rule(
    "When an instructor runs tutors lab-check on a course folder, tutors shall carry out the steps of each lab in a new folder, print each problem it meets and exit with status 1 if there is a problem, else status 0.",
    ({ RuleScenario }) => {
      RuleScenario("A lab that works", ({ Given, When, Then, And }) => {
        Given("a course with a lab that builds a small site", lab);
        When("the instructor runs tutors lab-check on it", run);
        Then("the output shall include {string}", includes);
        And("the exit status shall be {int}", exits);
        And("the course folder shall be unchanged", () => {
          expect(new Set(readdirSync(root, { recursive: true, encoding: "utf8" }))).toEqual(new Set(["course.md", "topic-1", "topic-1/book-1", "topic-1/book-1/01.md"]));
        });
      });
      RuleScenario("A lab with a page that fails", ({ Given, When, Then, And }) => {
        Given("a course with a lab that builds a small site", lab);
        And("the site's about page fails with {string}", failingPage);
        When("the instructor runs tutors lab-check on it", run);
        Then("the output shall include {string}", includes);
        And("the exit status shall be {int}", exits);
      });
    }
  );

  Rule(
    "When a step fails during tutors lab-check, tutors shall try its candidate fixes in copies of the student's project and report the first that gets past the failure, with the line of the notes to change.",
    ({ RuleScenario }) => {
      RuleScenario("A package has changed since the notes were written", ({ Given, When, Then, And }) => {
        Given("a course with a lab that builds a small site", lab);
        And("the site needs version {int} of {string} and students now get version {string}", (_ctx, major: number, name: string, now: string) => {
          const installs = (version: string) => (project: Project) => project.write(`node_modules/${name}/package.json`, JSON.stringify({ version }));
          notes = siteNotes(`{ "${name}": "^${major}.1.0" }`);
          notes[notes.length - 1] = block("bash", `npm install ${name}\nnpm start`);
          pretend = {
            commands: { [`npm install ${name}`]: installs(now), [`npm install ${name}@${major}`]: installs(`${major}.1.0`) },
            app: (project) => (project.installed(name)?.startsWith(`${major}.`) ? ({ path }) => pages[path] ?? { status: 404 } : `Error: ${name} has no such export`)
          };
        });
        When("the instructor runs tutors lab-check on it", run);
        Then("the report shall say {string}", saysTitle);
        And("the report shall give the fix {string}, tried, at the line that installs {string}", (_ctx, fix: string, name: string) => {
          const [fault] = labs[0].faults;
          expect(fault.fix?.map((one) => one.text)).toEqual([fix]);
          expect(fault.solved).toBe(true);
          expect(readFileSync(join(root, fault.file), "utf8").split("\n")[fault.line - 1]).toBe(`npm install ${name}`);
        });
      });
      RuleScenario("No fix is known", ({ Given, When, Then, And }) => {
        Given("a course with a lab that builds a small site", lab);
        And("the site's about page fails with {string}", failingPage);
        When("the instructor runs tutors lab-check on it", run);
        Then("the report shall say {string}", saysTitle);
        And("the report shall give no fix", () => expect(labs[0].faults[0].fix).toBeNull());
      });
    }
  );

  Rule(
    "If a lab needs a database this computer does not have or a set-up wizard, then tutors shall stop checking that lab there and report it as checked in part, with the reason.",
    ({ RuleScenario }) => {
      RuleScenario("A lab that needs MongoDB", ({ Given, When, Then, And }) => {
        Given("a course with a lab that builds a small site", lab);
        And("the site depends on {string}", (_ctx, name: string) => {
          notes = siteNotes(`{ "${name}": "^8.0.0" }`);
        });
        When("the instructor runs tutors lab-check on it", run);
        Then("the report shall say the lab was checked in part because {string}", partly);
        And("the exit status shall be {int}", exits);
      });
      RuleScenario("A lab that starts with a wizard", ({ Given, When, Then, And }) => {
        Given("a course with a lab whose first command is {string}", (_ctx, command: string) => {
          notes = ["# Create\n", block("bash", command)];
        });
        When("the instructor runs tutors lab-check on it", run);
        Then("the report shall say the lab was checked in part because {string}", partly);
        And("no command shall have been run", nothingRan);
      });
    }
  );

  Rule("Where the option --read is chosen for tutors lab-check, tutors shall print what it takes each step to ask for and run none of the lab's commands.", ({ RuleScenario }) => {
    RuleScenario("Reading a lab without running it", ({ Given, When, Then, And }) => {
      Given("a course with a lab that builds a small site", lab);
      When("the instructor runs tutors lab-check on it with {string}", runWith);
      Then("the output shall include {string}", includes);
      And("no command shall have been run", nothingRan);
    });
    RuleScenario("Following a lab", ({ Given, When, Then }) => {
      Given("a course with a lab that builds a small site", lab);
      When("the instructor runs tutors lab-check on it", run);
      Then("the command {string} shall have been run", (_ctx, command: string) => expect(ran).toContain(command));
    });
  });

  Rule(
    "Tutors shall run a lab's commands with an empty home folder and without the instructor's environment variables, other than the ones that name a proxy, its certificate or an npm registry.",
    ({ RuleScenario }) => {
      let env: Record<string, string | undefined> = {};
      let home = "";
      RuleScenario("A token in the instructor's environment", ({ Given, When, Then, And }) => {
        Given("the instructor's environment has {string} set to {string} and {string} set to {string}", (_ctx, one: string, first: string, two: string, second: string) => {
          env = { PATH: process.env.PATH, HOME: "/home/instructor", [one]: first, [two]: second };
        });
        When("a lab's command prints its environment", async () => {
          const work = folderOf();
          home = join(work, "home");
          out = (await localMachine(home, { env }).run("env", work)).out;
        });
        Then("it shall print {string}", includes);
        And("it shall not print {string}", (_ctx, text: string) => expect(out).not.toContain(text));
        And("its home folder shall be empty", () => {
          expect(out).toContain(`HOME=${home}\n`);
          expect(readdirSync(home)).toEqual([]);
        });
      });
    }
  );

  Rule("If tutors lab-check cannot find a lab in the folder, then tutors shall print the reason and exit with status 3.", ({ RuleScenario }) => {
    RuleScenario("A folder with no labs", ({ Given, When, Then, And }) => {
      Given("a course with no labs", () => {
        notes = [];
      });
      When("the instructor runs tutors lab-check on it", run);
      Then("the error output shall begin {string}", (_ctx, text: string) => expect(err.startsWith(text)).toBe(true));
      And("the exit status shall be {int}", exits);
    });
  });
});
