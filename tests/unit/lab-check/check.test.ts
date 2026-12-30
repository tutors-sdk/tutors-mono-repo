import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { checkLab, type LabResult } from "../../../src/course/lab-check/src/check.ts";
import type { Project } from "../../../src/course/lab-check/src/project.ts";
import { readCourse } from "../../../src/course/lab-check/src/read.ts";
import { folderOf, pretendMachine, type Asked, type Pretend, type Reply } from "../../support/pretend-machine.ts";

const zipOf = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));

/** Checks the last lab of a course made of these files, on a pretend computer. */
async function check(files: Record<string, string | Uint8Array>, pretend: Pretend = {}, at = -1) {
  const root = folderOf(files);
  const work = folderOf();
  const machine = pretendMachine(pretend);
  const labs = readCourse(root);
  const index = labs.length + at;
  const said: string[] = [];
  const result = await checkLab(labs[index], { root, work, machine, previous: labs[index - 1], following: labs.slice(index + 1), say: (line) => said.push(line) });
  return { result, ran: machine.ran, said: said.join("\n"), work };
}

/** The line of a page that holds some text, counted as an editor does. */
const lineOf = (markdown: string, text: string, nth = 0) =>
  markdown
    .split("\n")
    .map((line, i) => (line.includes(text) ? i + 1 : 0))
    .filter(Boolean)[nth];

const did = (result: LabResult) => result.steps.flatMap((step) => step.did.map((one) => `${one.what} ${one.text}`));

const page = (...blocks: string[]) => `${blocks.join("\n\n")}\n`;
const block = (lang: string, code: string) => `~~~${lang}\n${code}\n~~~`;
const file = (name: string, lang: string, code: string) => page(`### ${name}`, block(lang, code));

const PACKAGE = '{\n  "name": "tiny",\n  "scripts": { "start": "node src/server.js", "test": "mocha" }\n}';
const SERVER = 'const name = process.env.COOKIE_NAME;\nstart(name, { about: "/about" });';

const site =
  (over: Record<string, Reply | string> = {}) =>
  ({ method, path }: Asked): Reply | string => {
    const pages: Record<string, Reply | string> = { "GET /": '<a href="/about">About</a>', "GET /about": "About us", ...over };
    return pages[`${method} ${path}`] ?? { status: 404, body: "Not found" };
  };

/** Starts as Node would: package.json has to parse and the settings the code reads have to be there. */
function tinyApp(project: Project) {
  try {
    JSON.parse(project.read("package.json"));
  } catch {
    return "npm error code EJSONPARSE\nnpm error JSON.parse Invalid package.json";
  }
  if (!/^COOKIE_NAME=/m.test(project.read(".env"))) return "ValidationError: no cookie name";
  return site();
}

const tiny = (json = PACKAGE, setting = "COOKIE_NAME") => ({
  "topic-01/book-1/00.Lab-1.md": "# Objectives\n\nMake a site.\n",
  "topic-01/book-1/01.md": `# Project\n\n${file("package.json", "json", json)}\n${file(".env", "", `${setting}=tiny`)}`,
  "topic-01/book-1/02.md": page("# Server", file("src/server.js", "javascript", SERVER), "Run the app:", block("bash", "npm start"))
});

describe("following a lab", () => {
  it("finds nothing wrong with a lab that works", async () => {
    const { result, ran, said } = await check(tiny(), { app: tinyApp });
    expect(result.faults).toEqual([]);
    expect(result).toMatchObject({ id: "topic-01/book-1", title: "Lab 1", startedFrom: "an empty folder", verdict: "fine", partly: null, stopped: null, download: null });
    expect(did(result)).toEqual(["edited package.json", "edited .env", "edited src/server.js", "started the app npm start", "started the app npm start"]);
    expect(result.steps.at(-1)?.did.at(-1)).toMatchObject({ pages: 2 });
    expect(ran).toEqual(["npm start", "npm start"]);
    expect(said).toBe("  Lab-1  Objectives\n  01  Project\n  02  Server");
  });

  it("finds each fault in turn, proves its fix and traces it to its line in the notes", async () => {
    const files = tiny(PACKAGE.replace("}\n}", "},\n}"), "cookie_name");
    const { result, said } = await check(files, { app: tinyApp });
    const notes = files["topic-01/book-1/01.md"];
    expect(result.verdict).toBe("stuck");
    expect(result.faults).toHaveLength(2);
    expect(result.faults[0]).toMatchObject({
      title: "package.json isn't valid",
      why: "There's a comma after the last item.",
      evidence: "JSON.parse Invalid package.json",
      file: "topic-01/book-1/01.md",
      line: lineOf(notes, '"scripts"'),
      step: "01",
      seenStep: "02",
      solved: false,
      tried: 1
    });
    expect(result.faults[0].fix?.[0].after).toBe('"scripts": { "start": "node src/server.js", "test": "mocha" }');
    expect(result.faults[1]).toMatchObject({
      title: "The settings file and the code use different names",
      evidence: "ValidationError: no cookie name",
      line: lineOf(notes, "cookie_name=tiny"),
      step: "01",
      solved: true
    });
    expect(result.faults[1].fix).toEqual([{ kind: "edit", text: "In .env, write COOKIE_NAME", before: undefined, after: undefined, file: ".env" }]);
    expect(said).toContain("fix: In .env, write COOKIE_NAME (tried, works)");
    expect(said).toContain("(tried, gets past this)");
  });

  it("reports a page that fails, with what the app printed, and says no fix was found", async () => {
    const { result, said } = await check(tiny(), { app: () => site({ "GET /about": { status: 500, prints: "ReferenceError: nothing is not defined\n    at handler" } }) });
    expect(result.verdict).toBe("look");
    expect(result.faults).toEqual([
      {
        title: "Opening /about fails",
        why: null,
        evidence: "ReferenceError: nothing is not defined",
        file: "topic-01/book-1/02.md",
        line: lineOf(tiny()["topic-01/book-1/02.md"], "npm start"),
        step: "02",
        seenStep: "02",
        fix: null,
        solved: false,
        tried: 0
      }
    ]);
    expect(said).toContain("no fix found");
  });

  it("describes a page that fails without printing, one that loops and a form that fails", async () => {
    const quiet = await check(tiny(), { app: () => site({ "GET /about": { status: 500 } }) });
    expect(quiet.result.faults[0].evidence).toBe("500 error, with nothing printed in the terminal");
    const loop = await check(tiny(), { app: () => site({ "GET /about": { status: 302, headers: [["location", "/about"]] } }) });
    expect(loop.result.faults[0].evidence).toBe("the browser is sent round in circles and never gets a page");
    const form = await check(tiny(), {
      app: () => site({ "GET /": '<form method="post" action="/add"><input name="title"></form>', "POST /add": { status: 500, prints: "TypeError: no list" } })
    });
    expect(form.result.faults[0]).toMatchObject({ title: "Submitting the form to /add fails", evidence: "TypeError: no list" });
  });

  it("says when the app stops while it is being used", async () => {
    const { result } = await check(tiny(), { app: () => site({ "GET /about": { dies: true } }) });
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0].evidence).toBe("no answer (ECONNRESET)");
  });

  it("raises a link to nowhere once, at the end of the lab, since a later step may add the page", async () => {
    const { result } = await check(tiny(), { app: () => site({ "GET /": '<a href="/abuot">About</a>' }) });
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0]).toMatchObject({ title: "A link goes to a page that doesn't exist: /abuot", evidence: "404 for /abuot", line: 1, step: "02" });
  });

  it("does not follow exercises", async () => {
    const { result } = await check({ ...tiny(), "topic-01/book-1/03.Exercises.md": page("# Exercises", block("bash", "npm install left-pad")) }, { app: tinyApp });
    expect(result.steps.map((step) => step.name)).toEqual(["Lab-1", "01", "02"]);
  });

  it("refuses to start when the labs' port is taken", async () => {
    await expect(check(tiny(), { app: tinyApp, busyPorts: [3000] })).rejects.toThrow("Something is already using port 3000");
  });
});

const install = (name: string, version: string) => (project: Project) => project.write(`node_modules/${name}/package.json`, JSON.stringify({ version }));
const has = (project: Project, name: string, major: number) => project.installed(name)?.startsWith(`${major}.`);

describe("packages that have changed", () => {
  const notes = {
    "book-1/01.md": page(
      "# Store",
      file("package.json", "json", '{\n  "scripts": { "start": "node store.js" },\n  "dependencies": { "lowdb": "^5.1.0", "uuid": "^9.0.0" }\n}'),
      "Install it:",
      block("bash", "npm install lowdb"),
      block("bash", "npm start")
    )
  };
  const commands = {
    "npm install lowdb": (project: Project) => {
      install("lowdb", "8.0.0")(project);
      install("uuid", "12.0.1")(project);
    },
    "npm install lowdb@5": install("lowdb", "5.1.0"),
    "npm install uuid@9": install("uuid", "9.0.1")
  };

  it("goes back to the version the notes were written with, and points at the install command", async () => {
    const { result } = await check(notes, {
      commands,
      app: (project) => (has(project, "lowdb", 5) ? site() : `Error: './node' is not exported from ${project.dir}/node_modules/lowdb/package.json`)
    });
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0]).toMatchObject({
      title: "lowdb has changed since this was written",
      why: "The notes were written with lowdb 5. Students now get 8.0.0.",
      evidence: "Error: './node' is not exported from node_modules/lowdb/package.json",
      line: lineOf(notes["book-1/01.md"], "npm install lowdb"),
      solved: true
    });
    expect(result.faults[0].fix?.map((fix) => fix.text)).toEqual(["npm install lowdb@5"]);
  });

  it("tries them together when no single one is enough", async () => {
    const { result } = await check(notes, { commands, app: (project) => (has(project, "lowdb", 5) && has(project, "uuid", 9) ? site() : "Error: broken") });
    expect(result.faults[0]).toMatchObject({ title: "Several packages have changed since this was written", solved: true });
    expect(result.faults[0].why).toBe("The notes were written with lowdb 5. Students now get 8.0.0. The notes were written with uuid 9. Students now get 12.0.1.");
  });

  it("prefers the author's own later version of the line the error complains about", async () => {
    const older = {
      "book-1/01.md": page(
        "# Cookies",
        file("package.json", "json", '{\n  "scripts": { "start": "node server.js" },\n  "dependencies": { "cookie": "^11.0.0" }\n}'),
        file("server.js", "javascript", 'const cookies = auth("cookie", {\n  validateFunc: accounts.validate\n});'),
        "Install it:",
        block("bash", "npm install cookie"),
        block("bash", "npm start")
      ),
      "book-2/01.md": "# Next\n",
      "book-2/archives/next.zip": zipOf({ "next/server.js": 'log();\nconst cookies = auth("cookie", {\n  validate: accounts.validate\n});\n' })
    };
    const { result } = await check(
      older,
      {
        commands: { "npm install cookie": install("cookie", "12.0.0"), "npm install cookie@11": install("cookie", "11.0.0") },
        app: (project) => (project.read("server.js").includes("validateFunc") && !has(project, "cookie", 11) ? 'ValidationError: "validateFunc" is not allowed' : site())
      },
      -2
    );
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0]).toMatchObject({
      title: "cookie has changed since this was written",
      why: "This worked with cookie 11. Students now get 12.0.0, which doesn't accept it. The finished project for 01 already has the new way.",
      line: lineOf(older["book-1/01.md"], "validateFunc"),
      solved: true
    });
    expect(result.faults[0].fix?.[0]).toMatchObject({ kind: "finished", before: "validateFunc: accounts.validate", after: "validate: accounts.validate", file: "server.js" });
  });

  it("installs a package the notes forgot", async () => {
    const forgot = {
      "book-1/01.md": page(
        "# Joi",
        file("package.json", "json", '{ "scripts": { "start": "node a.js" } }'),
        file("a.js", "javascript", 'import Joi from "joi";'),
        block("bash", "npm start")
      )
    };
    const { result } = await check(forgot, {
      commands: { "npm install joi": install("joi", "18.0.0") },
      app: (project) => (project.installed("joi") ? site() : "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'joi' imported from a.js")
    });
    expect(result.faults[0]).toMatchObject({ title: "The step never says to install joi", solved: true });
    expect(result.faults[0].fix).toEqual([{ kind: "command", text: "npm install joi", before: undefined, after: undefined, file: undefined }]);
  });
});

describe("tests in the notes", () => {
  const notes = (...rest: string[]) => ({
    "book-1/01.md": page(
      "# Tests",
      file("package.json", "json", '{ "scripts": { "test": "mocha" } }'),
      file("test/user-test.js", "javascript", 'import { db } from "../db.js";\nsuite("users", () => {});'),
      ...rest
    )
  });
  const FAILS = "  users\n    1) deletes one user\n\n  0 passing\n  1 failing\n\n  1) users\n       deletes one user:\n     AssertionError: expected 3 to equal 2";
  const failing = {
    "npm test": () => {
      throw new Error(FAILS);
    }
  };

  it("accepts a failure the notes say to expect", async () => {
    const { result } = await check(notes("The test fails:", block("bash", "npm test"), "It will fail."), { commands: failing });
    expect(result.faults).toEqual([]);
    expect(did(result)).toContain("failed as expected npm test");
  });

  it("speaks up when the notes' own cure does not cure it", async () => {
    const files = notes("Run it now, and the test fails.", "### db.js", "Change it to this:", block("javascript", "export const db = { deleteAll() {} };"));
    const { result } = await check(files, { commands: failing });
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0]).toMatchObject({
      title: "The test still fails after the change that is meant to fix it",
      why: 'The test is "deletes one user".',
      evidence: "AssertionError: expected 3 to equal 2",
      line: lineOf(files["book-1/01.md"], "export const db") - 1,
      fix: null
    });
  });

  it("is satisfied when the cure works", async () => {
    const cured = {
      "npm test": (project: Project) => {
        if (!project.has("db.js")) throw new Error(FAILS);
      }
    };
    const { result } = await check(notes("Run it now, and the test fails.", "### db.js", "Change it to this:", block("javascript", "export const db = { deleteAll() {} };")), {
      commands: cured
    });
    expect(result.faults).toEqual([]);
    expect(result.verdict).toBe("fine");
  });

  it("names the test that fails when the notes say it should pass", async () => {
    const { result } = await check(notes("The tests should pass now."), { commands: failing });
    expect(result.faults[0]).toMatchObject({ title: 'A test fails: "deletes one user"', why: null });
  });

  it("ignores style problems a linter finds, but not a linter that can't run", async () => {
    const lint = (out: string) =>
      check(notes(block("bash", "npm run lint")), {
        commands: {
          "npm run lint": () => {
            throw new Error(out);
          }
        }
      });
    expect((await lint("✖ 4 problems")).result.faults).toEqual([]);
    expect((await lint("Oops! ESLint couldn't find a configuration file.")).result.faults[0]).toMatchObject({ title: "npm run lint fails" });
  });
});

describe("what the notes leave to the student", () => {
  it("answers npm init, whatever its flags, and leaves a wizard to a person", async () => {
    const { ran } = await check({ "book-1/01.md": page("# Start", block("bash", "npm init --yes\ncode .\nnpm install --global x\nnpm i eslint")) });
    expect(ran).toEqual(["npm init -y", "npm i eslint"]);
    for (const wizard of ["npm init svelte@next", "npx sv create app", "npx -y create-vite", "yarn create vite", "pnpm create vite"]) {
      const stopped = await check({ "book-1/01.md": page("# Start", block("bash", wizard)) });
      expect(stopped.ran, wizard).toEqual([]);
      expect(stopped.result.stopped, wizard).toContain(wizard);
      expect(stopped.said, wizard).toContain("    stopped: step 1 (Start) uses a set-up wizard");
    }
  });

  it("skips what is only for Windows, and says so", async () => {
    const { result } = await check({ "book-1/01.md": page("# Start", "On windows machines:", block("bash", "set A=1"), block("bash", "npm install")) });
    expect(result.steps[0].did).toMatchObject([
      { what: "skipped", text: "Windows only" },
      { what: "ran", line: 10, text: "npm install" }
    ]);
  });

  it("starts the app the way the notes last did, and does not run it twice for nothing", async () => {
    const files = { "book-1/01.md": page("# Dev", file("package.json", "json", '{ "scripts": { "dev": "vite", "start": "x" } }'), block("bash", "npm run dev"), "Try this.") };
    const { ran } = await check(files, { app: () => site() });
    expect(ran).toEqual(["npm run dev", "npm run dev"]);
  });

  it("does not run tests a project does not have, nor an app it cannot start", async () => {
    const none = file("package.json", "json", '{ "scripts": { "test": "echo \\"Error: no test specified\\" && exit 1" } }');
    const { ran, result } = await check({ "book-1/01.md": page("# Tests", none, "The tests should pass.", "Try this.") });
    expect(ran).toEqual([]);
    expect(result.faults).toEqual([]);
  });

  it("runs the tests for a new test in a project with no app", async () => {
    const { ran } = await check({ "book-1/01.md": page("# Tests", file("package.json", "json", '{ "scripts": { "test": "mocha" } }'), "Try this new test out.") });
    expect(ran).toEqual(["npm test"]);
    const app = await check(
      { "book-1/01.md": page("# Tests", file("package.json", "json", '{ "scripts": { "test": "mocha", "start": "x" } }'), "Try this new test out.") },
      { app: () => site() }
    );
    expect(app.ran).toEqual(["npm start", "npm start"]);
  });

  it("does not take a script that does its work and ends for an app that failed to start", async () => {
    const files = { "book-1/01.md": page("# Seed", file("package.json", "json", '{ "scripts": { "start": "node server.js" } }'), block("bash", "node seed.js"), "Try this.") };
    const { result, ran } = await check(files, { app: (_project, command) => (command === "node seed.js" ? { ends: "3 users added" } : site()) });
    expect(result).toMatchObject({ faults: [], verdict: "fine" });
    expect(ran).toEqual(["node seed.js", "npm start", "npm start"]);
    expect(did(result)).toContain("ran node seed.js");
    const broken = await check(files, { app: (_project, command) => (command === "node seed.js" ? "Error: no database" : site()) });
    expect(broken.result.faults).toMatchObject([{ title: "The app doesn't start", evidence: "Error: no database" }]);
  });

  it("points at the command that failed, not only at its block", async () => {
    const commands = {
      "npm run build": () => {
        throw new Error("Error: no build");
      }
    };
    const files = { "book-1/01.md": page("# Build", block("bash", "npm install\nnpm run build")) };
    const { result } = await check(files, { commands });
    expect(result.faults).toMatchObject([{ title: "npm run build fails", evidence: "Error: no build", line: lineOf(files["book-1/01.md"], "npm run build") }]);
  });

  it("adds to the file the student had open last, after what went in before", async () => {
    const suite = (name: string) => `suite("${name}", () => {\n  test("one", () => {});\n});`;
    const { result } = await check({
      "book-1/01.md": page(
        "# Tests",
        file("b-test.js", "javascript", suite("b")),
        file("a-test.js", "javascript", suite("a")),
        "## Next",
        block("javascript", 'test("two", () => {});'),
        block("javascript", 'test("three", () => {});')
      )
    });
    expect(did(result)).toEqual(["edited b-test.js", "edited a-test.js", "edited a-test.js", "edited a-test.js"]);
  });

  it("notes a slip in the name of a file that is there", async () => {
    const { result } = await check({
      "book-1/01.md": page("# Lint", file(".eslintrc.json", "json", '{ "rules": {} }'), file("esliintrc.json", "json", '{ "rules": { "quotes": "off" } }'))
    });
    expect(result.unclear).toMatchObject([{ kind: "name", name: "esliintrc.json", instead: ".eslintrc.json" }]);
  });

  it("does not raise a folder the page names in words", async () => {
    const files = {
      "book-1/01.md": page("# Views", "Add this to the views folder:", file("about.hbs", "html", "<p>About</p>")),
      "book-1/archives/one.zip": zipOf({ "src/views/about.hbs": "", "notes.txt": "" })
    };
    const { result } = await check(files);
    expect(result.unclear).toEqual([]);
    expect(did(result)).toEqual(["edited src/views/about.hbs"]);
  });
});

describe("where the check stops", () => {
  it("stops at a set-up wizard", async () => {
    const { result, ran } = await check({ "book-1/01.Create.md": page("# Create", block("bash", "npm create vite@latest\nnpm install")) });
    expect(result).toMatchObject({ verdict: "partly", stopped: "Create uses a set-up wizard (npm create vite@latest), which needs a person to answer it" });
    expect(result.partly).toBe(`it stopped early: ${result.stopped}`);
    expect(ran).toEqual([]);
  });

  it("stops at a database this computer does not have", async () => {
    const notes = {
      "book-1/04.md": page(
        "# Mongo",
        file("package.json", "json", '{ "scripts": { "start": "node a.js" }, "dependencies": { "mongoose": "^8.0.0" } }'),
        block("bash", "npm start")
      ),
      "book-1/05.md": "# More\n"
    };
    const { result, ran } = await check(notes, { app: () => site() });
    expect(result.stopped).toBe("from step 4 (Mongo) it needs a MongoDB database, which the check doesn't have");
    expect(result.steps).toHaveLength(1);
    expect(ran).toEqual([]);
    const running = await check(notes, { app: () => site(), busyPorts: [27017] });
    expect(running.result).toMatchObject({ stopped: null, verdict: "fine" });
  });

  it("stops when an app turns out to need a database", async () => {
    const { result } = await check(tiny(), { app: () => "MongooseServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017" });
    expect(result).toMatchObject({ faults: [], stopped: "it needs a MongoDB database, which the check doesn't have", verdict: "partly" });
  });

  it("leaves out global installs and changes of folder, and answers npm init", async () => {
    const { ran } = await check({ "book-1/01.md": page("# Start", block("bash", "cd site\nnpm init\nnpm install -g nodemon\n$ npm install joi")) });
    expect(ran).toEqual(["npm init -y", "npm install joi"]);
  });

  it("says when a lab has nothing to run, or when too much of its code could not be placed", async () => {
    expect((await check({ "book-1/01.md": "# Read this\n\nJust words.\n" })).result).toMatchObject({ verdict: "partly", partly: "it has no commands or app to run" });
    const lost = Array.from({ length: 3 }, (_, i) => block("javascript", `  part${i}: 1,\n  ...`));
    const { result } = await check({ "book-1/01.md": page("# Bits", block("bash", "npm install"), ...lost) });
    expect(result.partly).toBe("3 of its 3 pieces of code couldn't be followed");
    expect(did(result)).toContain("not followed part0: 1,");
  });
});

describe("the finished projects", () => {
  const finished = (files: Record<string, string>) => ({ "book-1/01.md": "# One\n", "book-1/archives/one.zip": zipOf(files) });
  const START = '{ "scripts": { "start": "node a.js" } }';

  it("starts a lab from the one before it, with its example settings", async () => {
    const { result, work } = await check(
      { ...finished({ "one/package.json": START, "one/.env_example": "NAME=a\n" }), "book-2/01.md": page("# Two", "Run the app and check that it should look like this.") },
      { app: (project) => (project.has(".env") ? site() : "Error: no settings") }
    );
    expect(result).toMatchObject({ startedFrom: "the finished project from 01", faults: [], verdict: "fine" });
    expect(work).toBeTruthy();
  });

  it("says when the download no longer runs", async () => {
    const broken = await check(finished({ "one/package.json": START, "one/a.js": "boom()" }), {
      app: (project) => (project.has("a.js") ? `ReferenceError: boom is not defined at ${project.dir}/a.js` : site())
    });
    expect(broken.result).toMatchObject({ download: "ReferenceError: boom is not defined at a.js", verdict: "look", faults: [] });
    expect(broken.said).toContain("The finished project doesn't run: ReferenceError: boom is not defined");
    const works = await check(finished({ "one/package.json": START }), { app: () => site() });
    expect(works.result.download).toBeNull();
    expect(works.said).toContain("The finished project installs and runs");
  });

  it("says when the download no longer installs, and uses npm run dev when it has no start", async () => {
    const fails = await check(finished({ "package.json": START }), {
      commands: {
        "npm install": () => {
          throw new Error("npm error code ERESOLVE\nnpm error ERESOLVE could not resolve");
        }
      }
    });
    expect(fails.result.download).toBe("ERESOLVE could not resolve");
    const dev = await check(finished({ "package.json": '{ "scripts": { "dev": "vite" } }' }), { app: () => site() });
    expect(dev.ran).toEqual(["npm install", "npm run dev"]);
  });

  it("fixes the notes from the lab's own finished project", async () => {
    const { result } = await check(
      {
        "book-1/01.md": page("# One", file("package.json", "json", START), file("a.js", "javascript", "const list = [];\nserve(lst);"), block("bash", "npm start")),
        "book-1/archives/one.zip": zipOf({ "package.json": START, "a.js": "const list = [];\nserve(list);\n" })
      },
      { app: (project) => (project.read("a.js").includes("lst") ? "Error: it stopped" : site()) }
    );
    expect(result.faults[0]).toMatchObject({
      title: "The app doesn't start",
      why: "The finished project for this lab does it differently from the notes.",
      line: 14,
      solved: true
    });
    expect(result.faults[0].fix?.[0].text).toBe("In a.js, change serve(lst); to serve(list);");
  });
});

describe("what costs students time", () => {
  it("notes files named without a folder, slips in names, loose code, missing pictures and settings", async () => {
    const files = {
      "book-1/01.md": page(
        "# Tidy",
        file("package.json", "json", '{ "scripts": { "start": "node src/server.js" } }'),
        file(".env", "", "db_name=a"),
        file("about.hbs", "html", "<p>About</p>"),
        file(".eslint.json", "json", '{ "rules": {} }'),
        file("src/server.js", "javascript", "const store = open(process.env.DB_NAME);"),
        "### src/server.js",
        'Add this import: ... import { a } from "./a.js";',
        "![](img/01.png)"
      ),
      "book-1/archives/one.zip": zipOf({ "src/views/about.hbs": "", ".eslintrc.json": "{}" })
    };
    const { result } = await check(files, { app: () => site() });
    const at = (text: string) => lineOf(files["book-1/01.md"], text);
    expect(result.unclear).toEqual([
      { kind: "folder", file: "book-1/01.md", line: at("<p>About</p>") - 1, name: "about.hbs", instead: "src/views/about.hbs" },
      { kind: "name", file: "book-1/01.md", line: at('"rules"') - 1, name: ".eslint.json", instead: ".eslintrc.json" },
      { kind: "loose", file: "book-1/01.md", line: at("Add this import"), name: "src/server.js" },
      { kind: "setting", name: "db_name", instead: "DB_NAME", file: "src/server.js" },
      { kind: "missing", file: "book-1/01.md", line: at("img/01.png"), name: "img/01.png" }
    ]);
  });

  it("waits for the full version of a listing that is first shown in part", async () => {
    const { result } = await check({
      "book-1/01.md": page("# Parts", "### a.js", "Add this line:", block("javascript", "const a = 1;\n..."), "All of it:", block("javascript", "const a = 1;\nconst b = 2;"))
    });
    expect(did(result)).toEqual(["read shown again in full further down", "edited a.js"]);
  });
});
