import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseCourse } from "../../../src/course/generator/src/tutors.ts";
import type { Lo, Playground, Topic } from "../../../src/course/model/src/types/learning-objects.ts";

/**
 * The edges of how a `playground-*` folder is read: which names count as the lecturer's
 * checks, which file is the entry point when there is no main, the 256 KiB limit, and a
 * playground.yaml that says less than it should.
 */

let scratch = "";
const LIMIT = 256 * 1024;

function write(file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function folder(name: string, files: Record<string, string>): void {
  for (const [file, contents] of Object.entries(files)) write(path.join(scratch, "topic-01-edges", `playground-${name}`, file), contents);
}

// Parsed afresh each time, so every test runs the builder itself (a mutation tester credits only the test that ran the code).
function playground(name: string): Playground {
  const [course] = parseCourse(scratch, true);
  const parsed = (course.los.find((lo: Lo) => lo.type === "topic") as Topic).los;
  const found = parsed.find((lo: Lo) => lo.type === "playground" && lo.route.endsWith(`playground-${name}`));
  expect(found, `no playground ${name}`).toBeDefined();
  return found as Playground;
}

const paths = (lo: Playground) => lo.files.map((file) => file.path);

beforeAll(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-playground-edges-"));
  write(path.join(scratch, "course.md"), "# Edges\n\nPlayground edges.\n");
  write(path.join(scratch, "topic-01-edges", "topic.md"), "# Edges\n");
  folder("01-not-tests", { "main.py": "1", "contest_entry.py": "2", "results.test.py.json": "{}", "notes.spec.js.txt": "x" });
  folder("02-dot-test", { "main.ts": "1", "calc.test.ts": "2" });
  folder("03-spec", { "main.js": "1", "calc.spec.js": "2" });
  folder("04-dash-test", { "main.py": "1", "test-calc.py": "2" });
  folder("05-no-main", { "a_helper.py": "1", "domain.py": "2" });
  folder("06-main-data", { "b.py": "1", "main.py.json": "{}" });
  folder("07-data-only", { "data.json": "{}" });
  folder("08-exact-limit", { "main.py": "x".repeat(LIMIT), "z.py": "x".repeat(LIMIT + 1) });
  folder("09-huge-tests", { "main.py": "1", "test_main.py": "x".repeat(LIMIT + 1) });
  folder("10-missing-tests", { "main.py": "1", "playground.yaml": "tests: absent.py\n" });
  folder("11-scalar-yaml", { "main.js": "1", "test_x.js": "2", "playground.yaml": "just words\n" });
  folder("12-bad-runtime", { "main.ts": "1", "playground.yaml": "runtime: java\nentry: 42\npackages: [numpy, 3]\nreadOnly: [main.ts, 7]\n" });
  folder("13-entry-last", { "aaa.py": "1", "bbb.py": "2", "main.py": "3", "zzz.json": "{}" });
  folder("14-empty", { "readme.md": "Nothing to run.\n" });
  folder("15-data-first", { "a.json": "{}", "b.py": "1" });
  folder("16-empty-yaml", { "main.py": "1", "playground.yaml": "" });
  folder("18-runtime-named", { "main.js": "1", "playground.yaml": "runtime: typescript\n" });
  folder("19-lab-image", { "main.py": "1", "img/main.png": "png", "playground-19-lab-image.png": "png" });
  folder("20-card-image", { "main.py": "1", "playground-20-card-image.png": "png" });
  folder("17-overrides", { "main.js": "1", "other.py": "2", "test_x.py": "3", "playground.yaml": "runtime: python\nentry: other.py\ntests: 5\nreadOnly: main.js\n" });
});

afterAll(() => {
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

afterEach(() => vi.restoreAllMocks());

describe("which files are the lecturer's checks", () => {
  it("counts only test_ or test- prefixes and .test/.spec source files", () => {
    const lo = playground("01-not-tests");
    expect(lo.tests).toBeUndefined();
    expect(paths(lo).sort()).toEqual(["contest_entry.py", "main.py", "notes.spec.js.txt", "results.test.py.json"]);
    expect(playground("02-dot-test").tests?.path).toBe("calc.test.ts");
    expect(playground("03-spec").tests?.path).toBe("calc.spec.js");
    expect(playground("04-dash-test").tests?.path).toBe("test-calc.py");
    expect(paths(playground("04-dash-test"))).toEqual(["main.py"]);
  });

  it("carries no checks when the named or found tests cannot be read", () => {
    expect(playground("09-huge-tests").tests).toBeUndefined();
    expect(paths(playground("09-huge-tests"))).toEqual(["main.py"]);
    expect(playground("10-missing-tests").tests).toBeUndefined();
  });
});

describe("the entry point without a main file", () => {
  it("takes the first runnable source, then the first file, then main.py", () => {
    expect(playground("05-no-main").entry).toBe("a_helper.py");
    expect(playground("06-main-data").entry).toBe("b.py");
    expect(playground("07-data-only").entry).toBe("data.json");
    expect(playground("07-data-only").runtime).toBe("python");
    expect(playground("15-data-first").entry).toBe("b.py");
  });

  it("lists the entry point first", () => {
    expect(paths(playground("13-entry-last"))).toEqual(["main.py", "aaa.py", "bbb.py", "zzz.json"]);
  });
});

describe("the size limit", () => {
  it("keeps a file of exactly 256 KiB and drops one byte more, saying so", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(paths(playground("08-exact-limit"))).toEqual(["main.py"]);
    expect(log.mock.calls.flat().join("\n")).toMatch(/z\.py is too large to inline/);
    expect(log.mock.calls.flat().join("\n")).not.toMatch(/08-exact-limit\/main\.py is too large/);
  });

  it("says so when a playground has nothing to run", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(playground("07-data-only").files).toHaveLength(1);
    expect(log.mock.calls.flat().join("\n")).not.toMatch(/playground-07-data-only\. A playground needs/);
    expect(playground("14-empty").files).toEqual([]);
    expect(log.mock.calls.flat().join("\n")).toMatch(/playground-14-empty\. A playground needs at least one/);
    expect(log.mock.calls.flat().join("\n")).not.toMatch(/playground-01-not-tests\. A playground needs/);
  });
});

describe("a playground.yaml that says too little", () => {
  it("falls back to the defaults when the yaml is not a mapping", () => {
    const lo = playground("11-scalar-yaml");
    expect(lo.runtime).toBe("javascript");
    expect(lo.entry).toBe("main.js");
    expect(lo.tests?.path).toBe("test_x.js");
    expect(lo.packages).toEqual([]);
  });

  it("reads an empty playground.yaml as no configuration", () => {
    const lo = playground("16-empty-yaml");
    expect(lo.entry).toBe("main.py");
    expect(lo.packages).toEqual([]);
  });

  it("takes the run-time and entry it names, over what the files suggest", () => {
    const lo = playground("17-overrides");
    expect(lo.runtime).toBe("python");
    expect(lo.entry).toBe("other.py");
    // tests: 5 is not a file name, so the checks are found by name as usual; readOnly must be a list.
    expect(lo.tests?.path).toBe("test_x.py");
    expect(lo.files.some((file) => file.readOnly)).toBe(false);
  });

  it("ignores values of the wrong kind", () => {
    const lo = playground("12-bad-runtime");
    expect(lo.runtime).toBe("typescript");
    expect(lo.entry).toBe("main.ts");
    expect(lo.packages).toEqual(["numpy"]);
    expect(lo.files).toEqual([{ path: "main.ts", content: "1", readOnly: true }]);
  });
});

describe("what playground.yaml names", () => {
  it("runs on the run-time it names even when the entry file suggests another", () => {
    expect(playground("18-runtime-named").runtime).toBe("typescript");
    expect(playground("18-runtime-named").entry).toBe("main.js");
  });
});

describe("the card image", () => {
  it("prefers an img/main picture, as a lab does", () => {
    const lo = playground("19-lab-image");
    expect(lo.img).toMatch(/\/img\/main\.png$/);
    expect(lo.imgFile).toBe("img/main.png");
  });

  it("falls back to the folder's own picture", () => {
    const lo = playground("20-card-image");
    expect(lo.img).toMatch(/playground-20-card-image\.png$/);
    expect(lo.imgFile).toBe("playground-20-card-image.png");
  });
});
