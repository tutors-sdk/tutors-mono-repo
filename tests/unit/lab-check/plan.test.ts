import { describe, expect, it } from "vitest";
import { family, fileIn, todos, type EditTodo } from "../../../src/course/lab-check/src/plan.ts";
import { tokens } from "../../../src/course/lab-check/src/read.ts";

const plan = (...blocks: string[]) => todos({ parts: tokens(blocks.join("\n\n")) });
const block = (lang: string, code: string) => `~~~${lang}\n${code}\n~~~`;
const kinds = (...blocks: string[]) => plan(...blocks).map((todo) => todo.do);
const edits = (...blocks: string[]) => plan(...blocks).filter((todo): todo is EditTodo => todo.do === "edit");

describe("what a step asks for", () => {
  it.each([
    ["src/server.js", "src/server.js"],
    ["`./src/server.js`:", "src/server.js"],
    ["package.json (Mac/Linux)", "package.json"],
    [".env", ".env"],
    [".eslintrc.json", ".eslintrc.json"],
    ["Create Package", null],
    ["version 2.0", null]
  ])("reads %s as the file %s", (text, file) => expect(fileIn(text)).toBe(file));

  it.each([
    ["a.mjs", "js"],
    ["a.tsx", "js"],
    ["package.json", "json"],
    ["a.hbs", "markup"],
    [".env", "plain"],
    ["config/.gitignore", "plain"],
    ["notes.yaml", "plain"],
    ["Main.java", "other"]
  ])("treats %s as %s", (name, kind) => expect(family(name)).toBe(kind));

  it("takes a heading that is a filename as where the code goes", () => {
    expect(edits("# Step", "## src/server.js", block("javascript", "const a = 1;"))).toEqual([
      { do: "edit", code: "const a = 1;", lang: "javascript", line: 5, files: ["src/server.js"], near: "src/server.js ", names: [], describes: false, loose: false }
    ]);
  });

  it("takes the file named nearest the code first, and the function it names", () => {
    const [edit] = edits("## a.js", "Look at b.js first.", "Then change `userStore.getUser()` in c.js (not a.html):", block("js", "getUser() {}"));
    expect(edit).toMatchObject({ files: ["c.js", "b.js", "a.js"], names: ["userStore"], near: "a.js Look at b.js first. Then change `userStore.getUser()` in c.js (not a.html):" });
  });

  it("leaves out a file the code could not belong in", () => {
    expect(edits("In a.js and view.hbs:", block("html", "<p>Hi</p>"))[0].files).toEqual(["view.hbs"]);
    expect(edits("In a.js and view.hbs:", block("json", "import a from 'a';"))[0].files).toEqual(["a.js"]);
    expect(edits("In package.json and a.js:", block("js", "const a = 1;"))[0].files).toEqual(["a.js"]);
    expect(edits("In routes.js and view.hbs:", block("js", '{ method: "GET" }'))[0].files).toEqual(["routes.js"]);
    expect(edits("In .env and Main.java:", block("java", "class A {}"))[0].files).toEqual(["Main.java"]);
  });

  it("runs commands, and does not run what they print", () => {
    expect(plan("Install it:", block("bash", "# first\n$ npm install joi\n\nnpm start"), block("", "added 1 package"))).toEqual([
      { do: "run", commands: ["npm install joi", "npm start"], line: 3, fails: false }
    ]);
    expect(kinds("## .gitignore", block("", "node_modules\nnpm-debug.log"))).toEqual(["edit"]);
    expect(kinds("## .npmrc", block("", "npm config"))).toEqual(["edit"]);
  });

  it("expects a failure the notes describe in words or show as output", () => {
    expect(plan(block("bash", "npm test"), "This will probably fail.")[0]).toMatchObject({ fails: true });
    expect(plan(block("bash", "npm test"), block("", "  2 passing\n  1 failing"))[0]).toMatchObject({ fails: true });
    expect(plan(block("bash", "npm test"), block("", "  2 passing\n  0 failing"))[0]).toMatchObject({ fails: false });
  });

  it("skips what is only for Windows", () => {
    expect(kinds("On **Windows,** install it:", block("", "npm install -g mocha"), "Now run it:", block("", "npm test"))).toEqual(["skip", "run"]);
    expect(kinds("## package.json (Windows)", block("json", '{ "a": 1 }'))).toEqual(["skip"]);
    expect(kinds("## package.json (Windows, Mac and Linux)", block("json", '{ "a": 1 }'))).toEqual(["edit"]);
    expect(kinds("On windows, do nothing.", "For Mac:", block("", "npm test"))).toEqual(["run"]);
    expect(plan("Are you on an old computer?", "If so:", block("", "npm test"))).toEqual([{ do: "skip", why: "Windows only", line: 5 }]);
  });

  it("skips an experiment until the next heading", () => {
    const detour = ["To see what an error looks like, add this:", block("js", "assert.equal(1, 2)"), "Run the test again and it will fail.", block("js", "more()")];
    expect(plan(...detour).map((todo) => (todo.do === "skip" ? todo.why : todo.do))).toEqual(["an experiment", "an experiment"]);
    expect(kinds(...detour, "## a.js", block("js", "const a = 1;"))).toEqual(["skip", "skip", "edit"]);
  });

  it("tells a listing that shows a result from one to type in", () => {
    const listing = block("json", '"devDependencies": { "chai": "^4.3.7" }');
    expect(edits("These appear alongside the others in `package.json`:", listing)[0].describes).toBe(true);
    expect(edits("Change the entries already in `package.json`:", listing)[0].describes).toBe(false);
    expect(edits("In `package.json`:", listing)[0].describes).toBe(false);
    expect(edits("## package.json", "This has been generated:", "## package.json", listing)[0].describes).toBe(true);
    expect(edits("What we have in a.js:", block("js", "const a = 1;"))[0].describes).toBe(false);
  });

  it("runs the app once the step is complete, and the tests each time they come up", () => {
    expect(plan("Try this now.", "## a.js", block("js", "const a = 1;"), "It is at http://localhost:3000.").map((todo) => [todo.do, todo.line])).toEqual([
      ["edit", 5],
      ["try", 9]
    ]);
    expect(plan("The tests should pass.", "## a.js", block("js", "const a = 1;"), "Now the test fails.")).toMatchObject([
      { do: "try", tests: true, fails: false },
      { do: "edit" },
      { do: "try", tests: true, fails: true }
    ]);
    expect(plan("Try this new test out, it should work.")).toMatchObject([{ do: "try", tests: false }]);
    expect(plan("Nothing to do here.")).toEqual([]);
  });

  it("finds an import left outside the code block", () => {
    expect(plan("## a.js", "Add ... import { b } from './b.js';")).toEqual([
      { do: "edit", code: "import { b } from './b.js';", lang: "js", line: 3, files: ["a.js"], near: "a.js", names: [], describes: false, loose: true }
    ]);
    expect(plan("Add ... import { b } from './b.js';")).toEqual([]);
  });
});
