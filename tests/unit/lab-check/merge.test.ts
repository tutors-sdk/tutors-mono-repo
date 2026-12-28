import { describe, expect, it } from "vitest";
import { alike, chunks, contained, covers, hasGap, kin, merge } from "../../../src/course/lab-check/src/merge.ts";

const routes = `import { a } from "./a.js";

export const webRoutes = [
  { method: "GET", path: "/", config: a.index },
];
`;
const store = `export const userStore = {
  async getUserById(id) {
    return users.find((u) => u._id === id);
  },
};
`;
const suite = `suite("users", () => {
  setup(async () => {
    db.init("json");
    await db.userStore.deleteAll();
  });

  test("one", () => {});
});
`;
const js = (existing: string, snippet: string, options = {}) => merge("a.js", existing, snippet, options);

describe("comparing code", () => {
  it("ignores layout and comments", () => {
    expect(contained("const a = {\n  // note\n  b: 1,\n};", "const a = { b: 1 };")).toBe(true);
    expect(contained("const a = 1;", "const b = 1;")).toBe(false);
    expect(contained("a();\nb();\nc();", "a();\n...\nc();")).toBe(true);
    expect(contained("a();", "...")).toBe(false);
  });

  it("splits at the lines of dots that stand for the rest", () => {
    expect(chunks("a();\n...\n\n  // ...\nb();\n<!-- ... -->\n…")).toEqual(["a();", "b();"]);
    expect(hasGap("a(...b);")).toBe(false);
    expect(hasGap("a();\n  # ...")).toBe(true);
  });

  it("scores how much two lines have in common", () => {
    expect(alike("a b", "a b")).toBe(1);
    expect(alike("a b c", "a")).toBeCloseTo(1 / 3);
    expect(alike("", "")).toBe(0);
  });

  it("knows a new version of a whole file, and calls of the same sort", () => {
    expect(covers('import a from "a";\nconst b = 1;', "const b = 2;\nconst c = 3;")).toBe(true);
    expect(covers("const b = 1;\nconst d = 1;", "const b = 2;")).toBe(false);
    expect(covers("const b = 1;", "const b = 2;\n...")).toBe(false);
    expect(covers('import a from "a";', 'import a from "a";')).toBe(false);
    expect(covers("export default { a: 1 };", "export default { a: 2 };")).toBe(true);
    expect(covers("const {", "const b = 2;")).toBe(false);
    expect(kin(suite, 'test("two", () => {});')).toBe(true);
    expect(kin(suite, 'bench("two", () => {});')).toBe(false);
    expect(kin(suite, "const a = 1;")).toBe(false);
    expect(kin("console.log(1);", "console.log(2);")).toBe(false);
    expect(kin("test(", 'test("two");')).toBe(false);
  });
});

describe("JavaScript from the notes", () => {
  it("replaces a whole file and leaves alone what is there already", () => {
    expect(js("const a = 1;", "const a = 2;\nconst b = 3;")).toEqual({ text: "const a = 2;\nconst b = 3;", how: "whole" });
    expect(js("const a = 1;\nconst b = 2;", "const a = 1;")).toEqual({ text: "const a = 1;\nconst b = 2;", how: "same" });
  });

  it("puts imports with the others and swaps one from the same place", () => {
    expect(js(routes, 'import { b } from "./b.js";')?.text).toContain('import { a } from "./a.js";\nimport { b } from "./b.js";\n');
    expect(js(routes, 'import { a, c } from "./a.js";')?.text).toMatch(/^import \{ a, c \} from "\.\/a\.js";\n\nexport/);
    expect(js("go();\nstop();\n", 'import "./b.js";')).toMatchObject({ text: 'import "./b.js";\ngo();\nstop();\n', how: "edited" });
    expect(js(routes, 'import { b } from "./b.js";', { addNew: false })).toBeNull();
  });

  it("adds routes to the list, and swaps one with the same method and path", () => {
    const merged = js(routes, 'import { b } from "./b.js";\n...\n  { method: "GET", path: "/b", config: b.index },');
    expect(merged?.text).toBe(`import { a } from "./a.js";
import { b } from "./b.js";

export const webRoutes = [
  { method: "GET", path: "/", config: a.index },
  { method: "GET", path: "/b", config: b.index },
];
`);
    expect(js(merged!.text, '{ method: "GET", path: "/b", config: b.index },')?.how).toBe("same");
    expect(js(routes, '{ method: "GET", path: "/", config: a.home },')?.text).toContain('[\n  { method: "GET", path: "/", config: a.home },\n]');
    expect(js(routes, '{ method: "GET", path: "/b" },', { addNew: false })).toBeNull();
    expect(js("const a = 1;", '{ method: "GET", path: "/b" },\n{ method: "GET", path: "/c" },')).toBeNull();
  });

  it("replaces a function with its new version, in the object the notes name", () => {
    const next = js(store, "  async getUserById(id) {\n    let u = users.find((x) => x._id === id);\n    if (u === undefined) u = null;\n    return u;\n  },");
    expect(next).toMatchObject({
      how: "edited",
      text: "export const userStore = {\n  async getUserById(id) {\n    let u = users.find((x) => x._id === id);\n    if (u === undefined) u = null;\n    return u;\n  },\n};\n"
    });
    const two = "export const accounts = {\n  login: {\n    handler: function () { return 1; },\n  },\n  signup: {\n    handler: function () { return 1; },\n  },\n};\n";
    expect(js(two, "handler: function () { return 2; },", { near: "The signup action" })?.text).toMatch(
      /login: \{\n\s+handler: function \(\) \{ return 1; \},[\s\S]+signup: \{\n\s+handler: function \(\) \{ return 2; \},/
    );
  });

  it("adds a function to the exported object, unless told not to", () => {
    const added = "  async deleteAll() {\n    users = [];\n  },";
    expect(js(store, added)?.text).toBe(`export const userStore = {
  async getUserById(id) {
    return users.find((u) => u._id === id);
  },

  async deleteAll() {
    users = [];
  },
};
`);
    expect(js(store, added, { addNew: false })).toBeNull();
    expect(js("const a = 1;", added)).toBeNull();
  });

  it("puts a new test beside the others, and one fragment after another", () => {
    const { text, at } = js(suite, 'test("two", () => {});')!;
    expect(text).toContain('  test("one", () => {});\n  test("two", () => {});\n});');
    expect(text.slice(0, at!)).toMatch(/test\("two", \(\) => \{\}\);$/);
    const after = js("const a = 1;\nfirst(a);\n", "second(a);", { cursor: 22 });
    expect(after?.text).toBe("const a = 1;\nfirst(a);\nsecond(a);\n");
    expect(js("const a = 1;\nfirst(a);\n", "second(a);")).toBeNull();
    expect(js("const a = 1;\nfirst(a);\n", "second(a);", { cursor: 99 })).toBeNull();
  });

  it("puts a new variable after the imports, and swaps a statement for its new version", () => {
    expect(js(routes, "const b = 1;")?.text).toMatch(/^import \{ a \} from "\.\/a\.js";\nconst b = 1;\n/);
    expect(js(suite, 'test("one", () => {\n  ok();\n});')?.text).toContain('  test("one", () => {\n    ok();\n  });\n');
    expect(js("export const a = 1;\nb();", "const a = 2;")).toBeNull();
    expect(js("function go() { return 1; }\nb();", "function go() {\n  return 2;\n}")?.text).toBe("function go() {\n  return 2;\n}\nb();");
    expect(js("await go(1);\nb();", "await go(1, 2);")?.text).toBe("await go(1, 2);\nb();");
  });

  it('keeps the rest of a function where the notes write "..."', () => {
    const { text } = js(suite, "...\n  setup(async () => {\n    db.init();\n    ...\n  });\n...")!;
    expect(text).toBe(suite.replace('db.init("json")', "db.init()"));
    const more = js(suite, "suite(other, () => {\n  setup(async () => {\n    ...\n    ready();\n  });\n  ...\n});");
    expect(more).toBeNull();
    const last = js(suite, 'suite("users", () => {\n  setup(async () => {\n    ...\n    ready();\n  });\n  ...\n});');
    expect(last?.text).toContain("await db.userStore.deleteAll();\n    ready();\n  });");
    const first = js(suite, 'suite("users", () => {\n  setup(async () => {\n    begin();\n    ...\n  });\n});');
    expect(first?.text).toContain('  setup(async () => {\n    begin();\n    db.init("json");');
  });

  it('keeps the other entries of an object or a list where the notes write "..."', () => {
    const added = js(store, "export const userStore = {\n  ...\n  async deleteAll() {\n    users = [];\n  },\n};");
    expect(added?.text).toMatch(/getUserById[\s\S]+\},\n {2}async deleteAll\(\) \{\n {4}users = \[\];\n {2}\},?\n\};/);
    const nested = js("export const a = {\n  b: {\n    c: 1,\n    d: 2,\n  },\n};\n", "  b: {\n    c: 3,\n    ...\n  },");
    expect(nested?.text).toBe("export const a = {\n  b: {\n    c: 3,\n    d: 2,\n  },\n};\n");
    expect(added?.text).not.toContain("THE_REST");
  });

  it('knows where a "..." is whatever brackets the strings and comments above it hold', () => {
    const page = 'export const page = {\n  open: "(",\n  close: 1,\n  last: 2,\n};\n';
    for (const line of ['open: ")}]",', "open: '{[(',", 'open: "a\\\\\\"}", // }', "open: 'it\\'s {', // {[("]) {
      const merged = js(page, `export const page = {\n  ${line}\n  ...\n};`);
      expect(merged?.text, line).toBe(page.replace('open: "(",', line.replace(/, \/\/.*/, ",")));
    }
    const list = js("const all = [\n  1,\n  2,\n];\ngo(all);\n", "const all = [\n  ...\n];\ngo(all, 3);");
    expect(list).toBeNull();
    const after = js("setup(() => {\n  one();\n  two();\n});\n", 'setup(() => {\n  one("//");\n  ...\n});');
    expect(after?.text).toBe('setup(() => {\n  one("//");\n  two();\n});\n');
  });

  it('gives up on a "..." it cannot work out, rather than guess', () => {
    expect(js(suite, "teardown(async () => {\n  close();\n  ...\n});")).toBeNull();
    expect(js(store, "  async other() {\n    ...\n  },")).toBeNull();
  });

  it("gives up on what is not JavaScript, and replaces a file that is broken", () => {
    expect(js("const a = 1;", "if (a {")).toBeNull();
    expect(js("const a = {", "const a = 1;")).toEqual({ text: "const a = 1;", how: "whole" });
    expect(js("const a = {", "a: 1, ...")).toBeNull();
  });
});

describe("other files", () => {
  const pkg = '{\n  "name": "a",\n  "scripts": { "start": "x" },\n  "rules": { "quotes": "off", "import/first": "off" }\n}';
  const json = (snippet: string) => merge("package.json", pkg, snippet);

  it("takes entries for package.json and leaves the rest", () => {
    const merged = json('"scripts": { "start": "y" },');
    expect(merged?.how).toBe("edited");
    expect(JSON.parse(merged!.text)).toEqual({ name: "a", scripts: { start: "y" }, rules: { quotes: "off", "import/first": "off" } });
    expect(JSON.parse(json('"type": "module"')!.text)).toMatchObject({ type: "module", name: "a" });
    expect(JSON.parse(json('"import/last": "off",')!.text).rules).toEqual({ quotes: "off", "import/first": "off", "import/last": "off" });
    expect(json('"unknown": 1')).toBeNull();
    expect(json('"scripts": { "start": "x" }')?.how).toBe("same");
    expect(json("scripts")).toBeNull();
  });

  it("takes a whole listing, broken or not, as the student would", () => {
    expect(json('{ "name": "b" }')).toEqual({ text: '{ "name": "b" }', how: "whole" });
    expect(json('{ "name": "b", }')).toEqual({ text: '{ "name": "b", }', how: "whole" });
    expect(json(pkg.replace(/\n/g, ""))?.how).toBe("same");
    expect(merge("package.json", "[]", '"a": 1')).toBeNull();
  });

  it("adds to an ignore file and replaces any other", () => {
    expect(merge(".gitignore", "node_modules\n", ".env")).toEqual({ text: "node_modules\n.env\n", how: "edited" });
    expect(merge(".env", "A=1", "A=2")).toEqual({ text: "A=2", how: "whole" });
    expect(merge("a.hbs", "<p>A</p><b>B</b>", "<p>A</p>")?.how).toBe("same");
    expect(merge("a.hbs", "<p>A</p>", "<p>\n...\n<i>")).toBeNull();
    expect(merge("a.hbs", "<p>A</p>", "<p>B</p>", { addNew: false })).toBeNull();
  });
});
