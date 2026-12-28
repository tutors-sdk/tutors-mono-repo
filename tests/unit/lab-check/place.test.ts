import { describe, expect, it } from "vitest";
import { place, type Desk } from "../../../src/course/lab-check/src/place.ts";
import type { EditTodo } from "../../../src/course/lab-check/src/plan.ts";
import { Project } from "../../../src/course/lab-check/src/project.ts";
import { folderOf } from "../../support/pretend-machine.ts";

const edit = (code: string, over: Partial<EditTodo> = {}): EditTodo => ({
  do: "edit",
  code,
  lang: "js",
  line: 1,
  files: [],
  near: "",
  names: [],
  describes: false,
  loose: false,
  ...over
});
const desk = (over: Partial<Desk> = {}): Desk => ({ finished: null, recent: [], cursors: new Map(), ...over });
const put = (files: Record<string, string>, todo: EditTodo, on = desk()) => place(todo, new Project(folderOf(files)), on);

const suite = (name: string) => `suite("${name}", () => {\n  test("one", () => {});\n});\n`;

describe("which file a piece of code goes in", () => {
  it("starts a new file from a whole listing only", () => {
    const spot = { said: "a.js", path: "a.js", from: "guess" };
    expect(put({}, edit("const a = 1;", { files: ["a.js"] }))).toEqual({ path: "a.js", text: "const a = 1;", how: "whole", unsure: [spot] });
    expect(put({}, edit("const a = 1;\n...", { files: ["a.js"] }))).toBeNull();
    expect(put({}, edit("a: 1,", { files: ["a.js"] }))).toBeNull();
    expect(put({}, edit("<p>A</p>", { files: ["a.hbs"], lang: "html" }))).toMatchObject({ path: "a.hbs", how: "whole" });
  });

  it("changes nothing when the code is there already, wherever it is", () => {
    const files = { "a.js": "const a = 1;\nconst b = 2;\n", "b.hbs": "<p>B</p><i>I</i>", "package.json": '{ "name": "a", "main": "a.js" }', "notes.txt": "const z = 1;" };
    expect(put(files, edit("const b = 2;", { files: ["c.js"] }))).toEqual({ path: "a.js", text: files["a.js"], how: "same", unsure: [] });
    expect(put(files, edit("<i>I</i>", { lang: "html" }))?.path).toBe("b.hbs");
    expect(put(files, edit('"main": "a.js"', { lang: "json" }))?.path).toBe("package.json");
    expect(put(files, edit("const z = 1;"))).toBeNull();
  });

  it("goes to the file that exports the object the notes name", () => {
    const files = { "a.js": "export const other = {\n  get() { return 1; },\n};\n", "store.js": "export const userStore = {\n  get() { return 1; },\n};\n" };
    expect(put(files, edit("  get() { return 2; },", { names: ["userStore"], files: ["a.js"] }))).toMatchObject({ path: "store.js", how: "edited" });
    expect(put(files, edit("  get() { return 2; },", { names: ["nobody"], files: ["a.js"] }))).toMatchObject({ path: "a.js", how: "edited" });
  });

  it("goes to the file its imports make sense from", () => {
    const files = { "src/server.js": "go();\nstop();", "src/api/routes.js": "go();\nstop();", "src/api/user.js": "" };
    expect(put(files, edit('import { user } from "./user.js";', { files: ["server.js", "routes.js"] }))?.path).toBe("src/api/routes.js");
    expect(put(files, edit('import { user } from "./api/user.js";', { files: ["routes.js", "server.js"] }))?.path).toBe("src/server.js");
  });

  it("notes a name that is a slip of a file that is there", () => {
    const placed = put({ ".eslintrc.json": '{ "rules": {} }' }, edit('{ "rules": { "quotes": "off" } }', { files: ["esliintrc.json"], lang: "json" }));
    expect(placed).toMatchObject({ path: ".eslintrc.json", how: "whole", unsure: [{ said: "esliintrc.json", path: ".eslintrc.json", from: "slip" }] });
  });

  it("carries on in the file with a statement of the same kind, the last one open first", () => {
    const files = { "a-test.js": suite("a"), "b-test.js": suite("b"), "server.js": "go();" };
    const two = edit('test("two", () => {});');
    expect(put(files, two)?.path).toBe("a-test.js");
    expect(put(files, two, desk({ recent: ["server.js", "b-test.js", "a-test.js"] }))?.path).toBe("b-test.js");
    expect(put(files, { ...two, near: "Now the a test:" }, desk({ recent: ["b-test.js"] }))?.path).toBe("a-test.js");
    expect(put(files, { ...two, lang: "html" })).toBeNull();
    expect(put(files, edit('bench("two", () => {});'))).toBeNull();
  });

  it("carries on by replacing a function or a whole file that is there, before adding to another", () => {
    const files = { "a.js": "export const a = {\n  get() { return 1; },\n};\n", "b.js": "export const b = {\n  set() { return 1; },\n};\n" };
    expect(put(files, edit("  set() { return 2; },"))).toMatchObject({ path: "b.js", how: "edited" });
    expect(put(files, edit("const b = { set() { return 3; } };\nconst c = 1;"))).toEqual({
      path: "b.js",
      text: "const b = { set() { return 3; } };\nconst c = 1;",
      how: "whole",
      unsure: []
    });
  });

  it("follows the last piece that went into the file", () => {
    const text = "const a = 1;\nfirst(a);\nlast(a);\n";
    const placed = put({ "a.js": text }, edit("middle(a);", { files: ["a.js"] }), desk({ cursors: new Map([["a.js", text.indexOf("\nlast")]]) }));
    expect(placed?.text).toBe("const a = 1;\nfirst(a);\nmiddle(a);\nlast(a);\n");
  });
});
