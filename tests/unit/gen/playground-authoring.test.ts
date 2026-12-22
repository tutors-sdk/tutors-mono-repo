import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseCourse } from "../../../src/course/generator/src/tutors";
import type { Lo, Playground, Topic } from "../../../src/course/model/src/types/learning-objects";

/**
 * Writing a playground: a real course folder built end to end, because that is the
 * interface an instructor actually has. Reading what students handed in is the reader's
 * route, tested in tests/unit/reader/playground-snapshots.test.ts.
 */

let scratch = "";

function write(file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function built(name: string): Playground {
  const [course] = parseCourse(scratch, true);
  const topic = course.los.find((lo: Lo) => lo.type === "topic") as Topic;
  return topic.los.find((lo: Lo) => lo.type === "playground" && lo.route.endsWith(name)) as Playground;
}

beforeAll(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-playground-bdd-"));
  write(path.join(scratch, "course.md"), "# Programming\n\nExercises.\n");
  const topic = path.join(scratch, "topic-01-exercises");
  write(path.join(topic, "topic.md"), "# Exercises\n");

  write(path.join(topic, "playground-01-simple", "main.py"), "print('hello')\n");

  const mixed = path.join(topic, "playground-02-mixed");
  write(path.join(mixed, "helper.py"), "def double(n):\n    return n * 2\n");
  write(path.join(mixed, "main.py"), "print(double(21))\n");
  write(path.join(mixed, "data.json"), '{ "answer": 42 }\n');
  write(path.join(mixed, "test_main.py"), "assert double(2) == 4\n");
  write(path.join(mixed, "notes.md"), "Read this first.\n");

  const configured = path.join(topic, "playground-03-configured");
  write(path.join(configured, "exercise.ts"), "export const answer = 42;\n");
  write(path.join(configured, "scaffold.ts"), "export const given = 1;\n");
  write(path.join(configured, "checks.ts"), "console.log(answer);\n");
  write(
    path.join(configured, "playground.yaml"),
    ["runtime: typescript", "entry: exercise.ts", "tests: checks.ts", "packages:", "  - lodash", "readOnly:", "  - scaffold.ts", ""].join("\n")
  );

  const oversized = path.join(topic, "playground-04-oversized");
  write(path.join(oversized, "main.js"), "console.log(1);\n");
  write(path.join(oversized, "huge.js"), `// ${"x".repeat(300 * 1024)}\n`);
});

afterAll(() => {
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});


describe("Instructor: Playground Authoring", () => {
  describe("WHEN the course is built from a folder holding a single Python file", () => {
    it("shall make that file the entry point", () => {
      expect(built("simple").entry).toBe("main.py");
    });

    it("shall choose the run-time from the entry point's extension", () => {
      expect(built("simple").runtime).toBe("python");
      expect(built("oversized").runtime).toBe("javascript");
    });

    it("shall need no configuration file to do so", () => {
      const lo = built("simple");
      expect(lo.files).toHaveLength(1);
      expect(lo.files[0].content).toContain("print('hello')");
    });
  });

  describe("The workspace holds what the exercise needs and nothing else", () => {
    it("shall carry the source and data files into the workspace", () => {
      const paths = built("mixed").files.map((file) => file.path);
      expect(paths).toContain("helper.py");
      expect(paths).toContain("data.json");
    });

    it("shall leave the prose out of it", () => {
      expect(built("mixed").files.map((file) => file.path)).not.toContain("notes.md");
    });

    it("shall list the entry point first", () => {
      expect(built("mixed").files[0].path).toBe("main.py");
    });
  });

  describe("WHEN the course is built from a folder holding a test file", () => {
    it("shall keep the tests out of the student's workspace", () => {
      expect(built("mixed").files.map((file) => file.path)).not.toContain("test_main.py");
    });

    it("shall carry the tests separately so the student can run them", () => {
      expect(built("mixed").tests?.path).toBe("test_main.py");
      expect(built("mixed").tests?.content).toContain("assert double(2) == 4");
    });
  });

  describe("WHERE a playground folder declares a playground.yaml", () => {
    it("shall take the run-time, entry point and packages from it", () => {
      const lo = built("configured");
      expect(lo.runtime).toBe("typescript");
      expect(lo.entry).toBe("exercise.ts");
      expect(lo.packages).toEqual(["lodash"]);
    });

    it("shall treat the file it names as the tests", () => {
      const lo = built("configured");
      expect(lo.tests?.path).toBe("checks.ts");
      expect(lo.files.map((file) => file.path)).not.toContain("checks.ts");
    });

    it("shall mark the files it names as read-only", () => {
      const lo = built("configured");
      expect(lo.files.find((file) => file.path === "scaffold.ts")?.readOnly).toBe(true);
      expect(lo.files.find((file) => file.path === "exercise.ts")?.readOnly).toBeUndefined();
    });
  });

  describe("IF a file in a playground folder is too large to inline", () => {
    it("shall leave it out rather than ship it to every student", () => {
      expect(built("oversized").files.map((file) => file.path)).not.toContain("huge.js");
    });

    it("shall build the rest of the workspace anyway", () => {
      expect(built("oversized").files.map((file) => file.path)).toEqual(["main.js"]);
    });
  });
});
