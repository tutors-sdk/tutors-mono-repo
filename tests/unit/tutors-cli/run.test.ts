import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runTutors } from "../../../src/apps/cli/src/run.ts";
import { usage } from "../../../src/apps/cli/src/commands.ts";
import config from "../../../src/apps/cli/package.json" with { type: "json" };

// The one function the npm package and the release programs both call (Rules 0777, 0804).
// The scenarios run the built program in a process of its own; these run the function in this one.
describe("runTutors", () => {
  let out = "";
  let err = "";
  let folder = "";

  beforeEach(() => {
    out = "";
    err = "";
    folder = mkdtempSync(join(tmpdir(), "run-tutors-"));
    vi.spyOn(process.stdout, "write").mockImplementation((text) => ((out += String(text)), true));
    vi.spyOn(process.stderr, "write").mockImplementation((text) => ((err += String(text)), true));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(folder, { recursive: true, force: true });
  });

  it("prints the program's version", async () => {
    expect(await runTutors(["--version"])).toBe(0);
    expect(out).toBe(`tutors ${config.version}\n`);
    expect(err).toBe("");
  });

  it("prints the usage for no command, on standard output", async () => {
    expect(await runTutors(["--help"])).toBe(0);
    expect(out).toBe(usage);
    expect(err).toBe("");
  });

  it("names a command it does not have, on standard error, and exits 2", async () => {
    expect(await runTutors(["publish"])).toBe(2);
    expect(out).toBe("");
    expect(err).toBe(`tutors: no command "publish"\n\n${usage}`);
  });

  it("validates a folder through the same writers and reports what it found", async () => {
    const status = await runTutors(["validate", folder, "--format", "json"]);
    expect(status).not.toBe(0);
    expect(JSON.parse(out)).toBeTypeOf("object");
  });

  it("sends import and rewire to their commands, which explain what they need when it is missing", async () => {
    for (const command of ["import", "rewire"]) {
      out = "";
      err = "";
      const status = await runTutors([command]);
      expect(status, command).not.toBe(0);
      expect(err, command).not.toBe("");
    }
  });

  it("sends lab-check to its command, which finds no labs in an empty folder", async () => {
    expect(await runTutors(["lab-check", folder])).toBe(3);
    expect(err).toBe(`No labs found in ${folder}. A lab's folder name starts with "book".\n`);
    expect(out).toBe("");
  });

  it("sends create with a pattern to the pattern command, which refuses a pattern it does not know", async () => {
    const status = await runTutors(["create", join(folder, "course"), "--pattern", "no-such-pattern"]);
    expect(status).not.toBe(0);
    expect(err).not.toBe("");
    expect(out).toBe("");
  });
});
