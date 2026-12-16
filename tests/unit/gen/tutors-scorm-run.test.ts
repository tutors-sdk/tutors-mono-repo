import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runTutorsScorm, type ScormGenerator } from "../../../src/course/generator/tutors-scorm/src/run.ts";

const dirs: string[] = [];
afterEach(() => {
  dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
  vi.restoreAllMocks();
});

function courseFolder(withCourseMd = true): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-run-"));
  dirs.push(dir);
  if (withCourseMd) fs.writeFileSync(path.join(dir, "course.md"), "# Course\n");
  return dir;
}

function generator(course: Record<string, unknown>, built = true) {
  const calls: string[] = [];
  const fake: ScormGenerator = {
    parseCourse: (() => [course, "lr"]) as never,
    generateStaticCourse: (async (_course: unknown, folder: string) => (calls.push(`site ${folder}`), built)) as never,
    copyAssets: ((_lr: unknown, folder: string) => void calls.push(`assets ${folder}`)) as never,
    generateScormCourse: (async (_course: unknown, _html: string, dest: string, options: { version: string; identifier?: string }) => {
      calls.push(`scorm ${options.version} ${options.identifier ?? "-"}`);
      return `${dest}/course-${options.version}.zip`;
    }) as never
  };
  return { fake, calls };
}

describe("tutors-scorm", () => {
  it("builds the website under scorm/build, then one package per version the course asks for", async () => {
    const dir = courseFolder();
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { fake, calls } = generator({ scormVersions: ["1.2", "2004"], scormIdentifier: "MY-COURSE" });
    expect(await runTutorsScorm(dir, "", fake)).toBe(0);
    expect(calls).toEqual([`site ${dir}/scorm/build`, `assets ${dir}/scorm/build`, "scorm 1.2 MY-COURSE", "scorm 2004 MY-COURSE"]);
    expect(out.mock.calls.map(([line]) => line)).toEqual([`SCORM 1.2 package written to ${dir}/scorm/course-1.2.zip\n`, `SCORM 2004 package written to ${dir}/scorm/course-2004.zip\n`]);
  });

  it("writes both versions when the course names none", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { fake, calls } = generator({});
    expect(await runTutorsScorm(courseFolder(), "", fake)).toBe(0);
    expect(calls.filter((call) => call.startsWith("scorm"))).toEqual(["scorm 1.2 -", "scorm 2004 -"]);
  });

  it("writes no package when the website build fails", async () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const { fake, calls } = generator({ scormVersions: ["1.2"] }, false);
    expect(await runTutorsScorm(courseFolder(), "", fake)).toBe(1);
    expect(calls).toHaveLength(1);
    expect(String(err.mock.calls[0][0])).toContain("no SCORM package was written");
  });

  it("refuses a folder without course.md", async () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const { fake, calls } = generator({});
    expect(await runTutorsScorm(courseFolder(false), "", fake)).toBe(1);
    expect(calls).toEqual([]);
    expect(String(err.mock.calls[0][0])).toContain("Cannot locate course.md");
  });
});
