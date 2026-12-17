import fs, { renameSync, rmSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPOSITORY, RepositoryChangeError, isRepositoryPath, isRepositoryWrite } from "../../support/keep-repository.ts";
import { runValidate } from "../../../src/course/creation/src/validate-cli.ts";

// Negative fixtures for the guard every Vitest config loads as a setup file (tests/support/keep-repository.ts).
// Nothing here changes the repository: every blocked call fails before it touches the disk.
describe("no test renames, deletes or overwrites the repository's own files (runway tier B)", () => {
  it("knows the tracked files and the folders above them, and nothing else", () => {
    expect(isRepositoryPath(REPOSITORY)).toBe(true);
    expect(isRepositoryPath(join(REPOSITORY, "src"))).toBe(true);
    expect(isRepositoryPath(join(REPOSITORY, "tests"))).toBe(true);
    expect(isRepositoryPath(join(REPOSITORY, "src/course/model/src/tutors.ts"))).toBe(true);
    expect(isRepositoryPath(join(REPOSITORY, "node_modules"))).toBe(false);
    expect(isRepositoryPath(join(REPOSITORY, "reports/no-such-report.json"))).toBe(false);
    expect(isRepositoryPath(join(tmpdir(), "src"))).toBe(false);
  });

  it("blocks renames and deletes of tracked paths, including named and promise imports", async () => {
    expect(() => fs.renameSync(join(REPOSITORY, "src"), join(REPOSITORY, "topic-src"))).toThrow(RepositoryChangeError);
    expect(() => renameSync(join(REPOSITORY, "tests"), join(REPOSITORY, "topic-tests"))).toThrow(/may not rename, delete or overwrite/);
    expect(() => rmSync(join(REPOSITORY, "src/course/model"), { recursive: true, force: true })).toThrow(RepositoryChangeError);
    expect(() => fs.unlinkSync(join(REPOSITORY, "package.json"))).toThrow(RepositoryChangeError);
    await expect(rm(join(REPOSITORY, "tests"), { recursive: true, force: true })).rejects.toBeInstanceOf(RepositoryChangeError);
    expect(fs.existsSync(join(REPOSITORY, "src/course/model/src/tutors.ts"))).toBe(true);
  });

  it("blocks overwriting a tracked file and adding a file at the top of the repository", async () => {
    expect(isRepositoryWrite(join(REPOSITORY, "netlify.toml"))).toBe(true);
    expect(isRepositoryWrite(join(REPOSITORY, "reports/no-such-report.json"))).toBe(false);
    expect(() => fs.writeFileSync(join(REPOSITORY, "netlify.toml"), "")).toThrow(RepositoryChangeError);
    expect(() => fs.copyFileSync(join(REPOSITORY, "package.json"), join(REPOSITORY, "src/course/model/package.json"))).toThrow(RepositoryChangeError);
    await expect(writeFile(join(REPOSITORY, "package.json"), "{}")).rejects.toBeInstanceOf(RepositoryChangeError);
    expect(fs.existsSync(join(REPOSITORY, "netlify.toml"))).toBe(false);
  });

  it("leaves scratch folders alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "keep-repository-"));
    fs.writeFileSync(join(dir, "a"), "a");
    renameSync(join(dir, "a"), join(dir, "b"));
    rmSync(dir, { recursive: true, force: true });
    expect(fs.existsSync(dir)).toBe(false);
  });

  // What a mutant that drops validate's folder argument does: Nightly 49913465507 lost src/ and tests/ to it.
  it("would otherwise let `tutors validate --fix` on the repository rename src/ and tests/", async () => {
    let out = "";
    await runValidate([REPOSITORY, "--plan"], { out: (t) => (out += t), err: () => {} });
    const moves = (JSON.parse(out) as { op: string; from?: string }[]).filter((op) => op.op === "move").map((op) => op.from);
    expect(moves).toEqual(expect.arrayContaining(["src", "tests"]));
  });
});
