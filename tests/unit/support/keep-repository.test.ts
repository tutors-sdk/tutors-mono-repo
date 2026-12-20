import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { REPOSITORY, RepositoryChangeError, isInRepository } from "../../support/keep-repository.ts";
import { diskCourse } from "../../../src/course/creation/src/course-fs.ts";

// Negative fixtures for the guard every Vitest config loads as a setup file (tests/support/keep-repository.ts).
// Nothing here changes the repository: every refused call fails before it touches the disk.
describe("no test lets the tutors CLIs change the repository's own files (runway tier B)", () => {
  const temps: string[] = [];
  afterEach(() => temps.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  it("knows the repository from a scratch folder", () => {
    expect(isInRepository(REPOSITORY)).toBe(true);
    expect(isInRepository(join(REPOSITORY, "src/course/model/src/tutors.ts"))).toBe(true);
    expect(isInRepository(join(tmpdir(), "src"))).toBe(false);
  });

  it("refuses a course folder's moves and writes inside the repository, and still reads it", async () => {
    const repository = diskCourse(REPOSITORY);
    await expect(repository.move("src", "topic-src")).rejects.toBeInstanceOf(RepositoryChangeError);
    await expect(repository.move("tests", "topic-tests")).rejects.toThrow(/may not change the repository's own files/);
    await expect(repository.write("netlify.toml", new Uint8Array())).rejects.toBeInstanceOf(RepositoryChangeError);
    await expect(diskCourse(join(REPOSITORY, "src")).move("../tests", "../topic-tests")).rejects.toBeInstanceOf(RepositoryChangeError);
    expect(await repository.exists("src/course/model/src/tutors.ts")).toBe(true);
    expect(existsSync(join(REPOSITORY, "netlify.toml"))).toBe(false);
  });

  it("leaves a course in a scratch folder alone", async () => {
    const dir = mkdtempSync(join(tmpdir(), "keep-repository-"));
    temps.push(dir);
    const course = diskCourse(dir);
    await course.write("a.md", new TextEncoder().encode("# A\n"));
    await course.move("a.md", "b.md");
    expect(readFileSync(join(dir, "b.md"), "utf8")).toBe("# A\n");
  });
});
