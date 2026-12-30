import { describe, expect, it, vi } from "vitest";
import { brokenJson, drift, explain, keyLine, missingSettings, versionsNoted } from "../../../src/course/lab-check/src/explain.ts";
import { applyHunk, fromFinished, hunks } from "../../../src/course/lab-check/src/finished.ts";
import { Project } from "../../../src/course/lab-check/src/project.ts";
import { tokens, type Lab } from "../../../src/course/lab-check/src/read.ts";
import { folderOf } from "../../support/pretend-machine.ts";

const projectOf = (files: Record<string, string> = {}) => new Project(folderOf(files));
const labOf = (title: string, finished: Record<string, string> | null, ...pages: string[]): Lab => ({
  id: title,
  title,
  steps: pages.map((markdown, i) => ({ file: `${i}.md`, name: `${i}`, title: "", markdown, parts: tokens(markdown), exercises: false })),
  finished: finished && Object.fromEntries(Object.entries(finished).map(([name, text]) => [name, new TextEncoder().encode(text)]))
});

describe("the line that says what went wrong", () => {
  it.each([
    ["node:internal\n  throw x\n\nTypeError: a is not a function\n    at foo", "TypeError: a is not a function"],
    ["Uncaught Error: no\nTypeError: b", "Uncaught Error: no"],
    ["Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'joi'", "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'joi'"],
    ["at Error (x:1)\n[server] Error starting: port", "[server] Error starting: port"],
    ["\u001b[31msh: 1: mocha: not found\u001b[0m\ndone", "sh: 1: mocha: not found"],
    ["npm error code ERESOLVE\nnpm error ERESOLVE could not resolve\nnpm error", "ERESOLVE could not resolve"],
    ["npm ERR! path /a/package.json\nnpm ERR! JSON.parse Unexpected token", "JSON.parse Unexpected token"],
    ["just\nwords\n\n", "words"],
    ["", ""]
  ])("picks it out of %j", (out, line) => expect(keyLine(out)).toBe(line));
});

describe("causes", () => {
  it("finds a comma too many, on its line, and takes it out", async () => {
    const project = projectOf({ "a.json": "", "b.json": "{}", "package.json": '{\n  "a": [1, 2,],\n  "b": 1,\n}' });
    expect(brokenJson(project)).toMatchObject({ file: "package.json", row: 2, text: '"a": [1, 2,],' });
    const cause = explain("npm error JSON.parse", project);
    expect(cause.title).toBe("package.json isn't valid");
    await cause.fixes[0].apply(project, vi.fn());
    expect(project.packageJson()).toEqual({ a: [1, 2], b: 1 });
    expect(brokenJson(project)).toBeNull();
  });

  it("offers no fix for JSON that is broken in another way, and leaves it out of other errors", () => {
    const project = projectOf({ "config.json": '{ "a" 1 }' });
    expect(brokenJson(project)).toEqual({ file: "config.json", mended: null, row: 1, text: '{ "a" 1 }' });
    expect(explain("can't read config.json", project)).toEqual({ title: "config.json isn't valid", why: "The file can't be read as JSON.", fixes: [] });
    expect(explain("TypeError: a", project)).toEqual({ title: null, why: null, fixes: [] });
  });

  it("finds settings in other capitals than the code reads", async () => {
    const project = projectOf({
      ".env": "cookie_name=a\n cookie_password = b\nPORT_A=1\n",
      "src/server.js": "go(process.env.COOKIE_NAME, process.env.COOKIE_PASSWORD, process.env.PORT, process.env.NODE_ENV);"
    });
    expect(missingSettings(project)).toEqual([
      { name: "COOKIE_NAME", file: "src/server.js", alike: "cookie_name" },
      { name: "COOKIE_PASSWORD", file: "src/server.js", alike: "cookie_password" }
    ]);
    const { why, fixes } = explain("Error: no", project);
    expect(why).toContain(".env sets cookie_name and cookie_password, but server.js reads COOKIE_NAME and COOKIE_PASSWORD.");
    expect(fixes.map((fix) => fix.text)).toEqual(["In .env, write COOKIE_NAME and COOKIE_PASSWORD"]);
    await fixes[0].apply(project, vi.fn());
    expect(project.read(".env")).toBe("COOKIE_NAME=a\n COOKIE_PASSWORD = b\nPORT_A=1\n");
    expect(missingSettings(project)).toEqual([]);
  });

  it("names settings nobody mentions, when there is a .env to add them to", () => {
    const one = explain("Error: no", projectOf({ ".env": "", "a.js": "process.env.db; process.env.db;", "a.md": "process.env.other" }));
    expect(one).toEqual({ title: "Nothing sets db", why: "a.js reads it from .env, and the notes never say to add it.", fixes: [] });
    const two = explain("Error: no", projectOf({ ".env": "", "a.js": "process.env.db; process.env.key;" }));
    expect(two).toMatchObject({ title: "Nothing sets db or key", why: "a.js reads them from .env, and the notes never say to add them." });
    expect(missingSettings(projectOf({ "a.js": "process.env.db" }))).toEqual([]);
  });

  it("names a package or a file the code imports and nothing provides", async () => {
    const project = projectOf({ "node_modules/joi/package.json": '{ "version": "1.0.0" }' });
    const lost = (name: string) => explain(`Error [ERR_MODULE_NOT_FOUND]: Cannot find package '${name}' imported from a.js`, project);
    expect(lost("@hapi/hapi/lib")).toMatchObject({
      title: "The step never says to install @hapi/hapi",
      why: "The code imports @hapi/hapi, but nothing before this point installs it."
    });
    const sh = vi.fn();
    await lost("uuid/v4").fixes[0].apply(project, sh);
    expect(sh).toHaveBeenCalledWith("npm install uuid");
    expect(lost("joi")).toEqual({ title: null, why: null, fixes: [] });
    expect(lost("fs")).toEqual({ title: null, why: null, fixes: [] });
    expect(explain("Cannot find module '/x/src/routes.js'", project)).toEqual({ title: "The code imports a file that isn't there yet: routes.js", why: null, fixes: [] });
  });
});

describe("versions", () => {
  it("reads those the author had from the notes, then the finished project", () => {
    const listing = '~~~json\n"dependencies": { "lowdb": "^5.1.0", "@hapi/hapi": "21.3.0", "version": "1.0.0" }\n~~~';
    expect([...versionsNoted(labOf("a", { "package.json": '{ "devDependencies": { "mocha": "~10.2.0" } }' }, listing, '~~~json\n{ "uuid": "9.0.0" }\n~~~'))]).toEqual([
      ["lowdb", "^5.1.0"],
      ["@hapi/hapi", "21.3.0"],
      ["mocha", "~10.2.0"]
    ]);
    expect(versionsNoted(labOf("a", null)).size).toBe(0);
  });

  it("offers the older version of what has moved on, the package the error names first", () => {
    const installed = (version: string) => JSON.stringify({ version });
    const project = projectOf({
      "package.json": '{ "devDependencies": { "mocha": "x" } }',
      "node_modules/lowdb/package.json": installed("7.0.1"),
      "node_modules/mocha/package.json": installed("12.0.0"),
      "node_modules/joi/package.json": installed("17.9.0"),
      "node_modules/odd/package.json": installed("2.0.0")
    });
    const noted = new Map([
      ["lowdb", "^5.1.0"],
      ["mocha", "^10.0.0"],
      ["joi", "^17.1.0"],
      ["gone", "1.0.0"],
      ["odd", "latest"]
    ]);
    expect(drift(project, noted)).toEqual([
      { name: "lowdb", was: 5, now: "7.0.1", dev: false },
      { name: "mocha", was: 10, now: "12.0.0", dev: true }
    ]);
    expect(explain("sh: ./node_modules/mocha/bin/_mocha: not found", project, noted).fixes.map((fix) => fix.text)).toEqual(["npm install -D mocha@10", "npm install lowdb@5"]);
  });
});

describe("fixes from the finished project", () => {
  it("splits the differences into separate edits", () => {
    const now = "a\nvalidateFunc: x\nb\nc\n";
    const all = hunks(now, "a\r\n  validate: x\r\nb\r\nc\r\nd\r\n\r\n");
    expect(all).toEqual([
      { row: 1, take: ["validateFunc: x"], put: ["  validate: x"] },
      { row: 4, take: [], put: ["d"] }
    ]);
    expect(applyHunk(now, all[0])).toBe("a\n  validate: x\nb\nc\n");
    expect(hunks("a\nb", "a\nb")).toEqual([]);
    expect(hunks("a\n\nb", "a\nb")).toEqual([]);
    expect(hunks("a\nb\nc", "c")).toEqual([{ row: 0, take: ["a", "b"], put: [] }]);
  });

  const mine = 'const auth = require("cookie", {\n  redirectTo: "/",\n  validateFunc: accounts.validate,\n});\n';
  const theirs = 'start();\nconst auth = require("cookie", {\n  validate: accounts.validate,\n});\n';

  it("offers the author's later version of the line the error points at first", async () => {
    const project = projectOf({ "src/server.js": mine });
    const [first, ...rest] = fromFinished('ValidationError: "validateFunc" is not allowed', project, [labOf("Lab 2", null), labOf("Lab 3", { "src/server.js": theirs })]);
    expect(first).toMatchObject({
      text: "In server.js, change validateFunc: accounts.validate, to validate: accounts.validate,",
      before: "validateFunc: accounts.validate,",
      after: "validate: accounts.validate,",
      from: "Lab 3",
      pointed: true,
      row: 3
    });
    expect(rest).toEqual([]);
    await first.apply(project, vi.fn());
    expect(project.read("src/server.js")).toContain("\n  validate: accounts.validate,\n");
  });

  it("compares all of the lab's own finished project", async () => {
    const project = projectOf({ "src/server.js": mine, "notes.txt": "a" });
    const fixes = fromFinished("Error: no", project, [labOf("Lab 2", { "src/server.js": theirs, "notes.txt": "b", "src/other.js": "x" })]);
    expect(fixes.map((fix) => fix.text)).toEqual([
      "In server.js, add start();",
      'In server.js, change redirectTo: "/", validateFunc: accounts.validate, to validate: accounts.validate,'
    ]);
    await fixes[0].apply(project, vi.fn());
    expect(project.read("src/server.js")).toBe(`start();\n${mine}`);
    expect(fromFinished("Error: no", projectOf({ ".env": "A=1\nB=2" }), [labOf("a", { ".env": "A=1" })])[0]).toMatchObject({ text: "In .env, take out B=2", before: "B=2" });
    expect(fromFinished("Error: no", project, [labOf("Lab 2", { "src/server.js": theirs })], 1)).toHaveLength(1);
  });

  it("leaves out large differences and lines that have little in common", () => {
    const long = Array.from({ length: 7 }, (_, i) => `line${i}();`).join("\n");
    expect(fromFinished("Error: no", projectOf({ "a.js": "x();" }), [labOf("a", { "a.js": `x();\n${long}` })])).toEqual([]);
    expect(fromFinished("go is not defined", projectOf({ "a.js": "go(one, two, three);\nx();" }), [labOf("a", null), labOf("b", { "a.js": "x();\nstop(four);" })])).toEqual([]);
  });
});
