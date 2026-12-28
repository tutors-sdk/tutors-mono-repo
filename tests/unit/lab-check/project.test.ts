import { existsSync, mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { distance, locate, lookalike, Project } from "../../../src/course/lab-check/src/project.ts";
import type { Files } from "../../../src/course/lab-check/src/read.ts";
import { folderOf } from "../../support/pretend-machine.ts";

const projectOf = (files: Record<string, string> = {}) => new Project(folderOf(files));
const finishedOf = (...names: string[]): Files => Object.fromEntries(names.map((name) => [name, new Uint8Array()]));

describe("the student's folder", () => {
  it("lets nothing be written or read outside it", () => {
    const root = folderOf();
    const project = new Project(join(root, "project"));
    expect(() => project.write("../escaped.txt", "x")).toThrow('"../escaped.txt" is outside the project folder');
    expect(() => project.unpack({ "a/../../escaped.txt": new Uint8Array() })).toThrow("outside the project folder");
    expect(() => project.read("/etc/hosts")).toThrow("outside the project folder");
    expect(() => project.has("../project-2/a.js")).toThrow("outside the project folder");
    expect(existsSync(join(root, "escaped.txt"))).toBe(false);
    expect(project.path(".")).toBe(project.dir);
  });

  it("lists its own files, not the installed ones", () => {
    const project = projectOf({ "src/b.js": "", "a.js": "", "node_modules/x/index.js": "", ".git/HEAD": "", ".env": "" });
    expect(project.files()).toEqual([".env", "a.js", "src/b.js"]);
  });

  it("reads package.json and the version of a package that is installed", () => {
    const project = projectOf({ "package.json": '{ "scripts": { "start": "x" } }', "node_modules/@hapi/hapi/package.json": '{ "version": "21.3.0" }' });
    expect(project.packageJson()?.scripts).toEqual({ start: "x" });
    expect(project.installed("@hapi/hapi")).toBe("21.3.0");
    expect(project.installed("joi")).toBeNull();
    expect(projectOf({ "package.json": "{" }).packageJson()).toBeNull();
  });

  it("copies everything over what was there, with links kept as links", () => {
    const project = projectOf({ "a.js": "new", "node_modules/x/cli.js": "x" });
    mkdirSync(join(project.dir, "node_modules/.bin"));
    symlinkSync("../x/cli.js", join(project.dir, "node_modules/.bin/x"));
    const copy = project.copyTo(join(folderOf({ "copy/old.js": "" }), "copy"));
    expect(copy.files()).toEqual(["a.js"]);
    copy.write("a.js", "changed");
    expect(project.read("a.js")).toBe("new");
    expect(readFileSync(join(copy.dir, "node_modules/.bin/x"), "utf8")).toBe("x");
  });
});

describe("where a file goes", () => {
  const present = projectOf({
    "src/server.js": 'import { c } from "./controllers/about-controller.js";',
    "src/models/user-store.js": "",
    ".eslintrc.json": "",
    "test/users-model-test.js": "",
    "a/index.js": "",
    "b/index.js": ""
  });
  const finished = finishedOf("src/views/about.hbs", "src/server.js", ".env", ".prettierrc.json", "a/main.css", "b/main.css");

  it.each([
    ["server.js", "src/server.js", "project"],
    ["../Server.js", "src/server.js", "project"],
    ["models/user-store.js", "src/models/user-store.js", "project"],
    ["index.js", "a/index.js", "project"],
    ["views/about.hbs", "src/views/about.hbs", "said"],
    ["about.hbs", "src/views/about.hbs", "finished"],
    [".env", ".env", "said"],
    ["about-controller.js", "src/controllers/about-controller.js", "imports"],
    ["utils/logger.js", "src/utils/logger.js", "said"],
    ["public/style.css", "public/style.css", "said"],
    ["package.json", "package.json", "said"],
    [".babelrc", ".babelrc", "said"],
    ["main.css", "main.css", "guess"],
    ["esliintrc.json", ".eslintrc.json", "slip"],
    ["eslintrc.json", ".eslintrc.json", "project"],
    ["user-model-test.js", "test/users-model-test.js", "slip"],
    ["abuot.hbs", "src/views/abuot.hbs", "guess"],
    ["helper.js", "helper.js", "guess"]
  ])("puts %s at %s (%s)", (name, path, from) => {
    expect(locate(name, present, finished)).toEqual({ path, from });
  });

  it("does not take a short name, or one the finished project has, for a slip", () => {
    const project = projectOf({ "user-store.js": "", "users-model-test.js": "" });
    expect(locate("users-store.js", project, null).from).toBe("slip");
    expect(locate("user.js", projectOf({ "users.js": "" }), null)).toEqual({ path: "user.js", from: "guess" });
    expect(locate("user-model-test.js", project, finishedOf("test/user-model-test.js"))).toEqual({ path: "test/user-model-test.js", from: "finished" });
    expect(locate("views/a.hbs", projectOf(), null)).toEqual({ path: "views/a.hbs", from: "said" });
  });

  it("finds a finished file whose name is a slip away", () => {
    expect(lookalike(".eslint.json", finishedOf("a.json", ".eslintrc.json"))).toBe(".eslintrc.json");
    expect(lookalike(".eslintrc.json", finishedOf(".eslintrc.json"))).toBeNull();
    expect(lookalike("a.js", finishedOf("a.json"))).toBeNull();
    expect(lookalike("a.js", null)).toBeNull();
  });

  it("counts the letters between two names", () => {
    expect([distance("", ""), distance("abc", "abc"), distance("abc", "ab"), distance("ab", "abc"), distance("abc", "axc"), distance("kitten", "sitting")]).toEqual([
      0, 0, 1, 1, 1, 3
    ]);
  });
});
