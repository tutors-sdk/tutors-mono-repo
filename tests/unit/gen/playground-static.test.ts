import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { generateStaticCourse, parseCourse } from "../../../src/course/generator/src/tutors";

/**
 * A static (tutors-lite) build gives every playground a page of its own under its topic, listing its
 * files, so a student reading a course published as plain HTML can still follow each exercise.
 */

let scratch = "";
let html = "";
let built = false;

function write(file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

beforeAll(async () => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-playground-static-"));
  write(path.join(scratch, "course.md"), "# Programming\n\nExercises.\n");
  const topic = path.join(scratch, "topic-01-exercises");
  write(path.join(topic, "topic.md"), "# Exercises\n");
  write(path.join(topic, "playground-01-doubling", "playground.md"), "# Doubling numbers\n\nWrite double(n).\n");
  write(path.join(topic, "playground-01-doubling", "main.py"), "print(2 * 21)\n");

  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const [course] = parseCourse(scratch, true);
  html = path.join(scratch, "html");
  built = await generateStaticCourse(course, html, path.resolve(__dirname, "../../../src/course/generator/src/templates/vento"));
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
});

describe("a static build of a course with a playground", () => {
  it("completes", () => {
    expect(built).toBe(true);
  });

  it("writes the playground's own page beneath its topic, listing its code for a student to read", () => {
    const page = path.join(html, "topic-01-exercises", "playground-01-doubling", "index.html");
    expect(fs.existsSync(page)).toBe(true);
    const text = fs.readFileSync(page, "utf8");
    expect(text).toContain("Run this in the Tutors reader");
    expect(text).toContain("main.py");
    expect(text).toContain("print(2 * 21)");
  });
});
