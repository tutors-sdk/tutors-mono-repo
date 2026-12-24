import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runImport, writeImport } from "../../../src/course/creation/src/import-cli.ts";
import { CourseDirectoryExistsError } from "../../../src/course/creation/src/scaffolder.ts";

const made: string[] = [];
const scratch = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-import-cli-test-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("tutors import", () => {
  it("creates a course from a folder of weekly material", async () => {
    const dir = scratch();
    const source = path.join(dir, "slides");
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(source, "Week01.pdf"), "slides");
    const errors: string[] = [];
    const result = await runImport([source, "--name", "Web", "--out", dir], { out: () => {}, err: (s) => errors.push(s) });
    expect(errors).toEqual([]);
    expect(result).toBe(0);
    expect(fs.readdirSync(path.join(dir, "web"))).toContain("course.md");
  });

  it.each(["web.mbz", "web.imscc"])("rejects %s without creating a course", async (name) => {
    const dir = scratch();
    const file = path.join(dir, name);
    fs.writeFileSync(file, "archive");
    const errors: string[] = [];
    expect(await runImport([file, "--name", "Web", "--out", dir], { out: () => {}, err: (s) => errors.push(s) })).toBe(1);
    expect(errors).toEqual([`Expected a folder of course material: ${file}\n`]);
    expect(fs.readdirSync(dir)).toEqual([name]);
  });

  it("says what is wrong with its arguments", async () => {
    const errors: string[] = [];
    expect(await runImport([], { out: () => {}, err: (text) => errors.push(text) })).toBe(1);
    expect(errors).toHaveLength(1);
  });

  it("never writes into a course folder that already exists", () => {
    const dir = scratch();
    expect(() => writeImport({ files: [], copies: [] } as never, dir, dir)).toThrow(CourseDirectoryExistsError);
  });
});
