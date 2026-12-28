import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { labCheckUsage, parseLabCheckArgs, runLabCheck, sourceOf, type LabCheckIo } from "../../../src/course/lab-check/src/cli.ts";
import { folderOf, pretendMachine, type Pretend } from "../../support/pretend-machine.ts";

const LAB = '# Site\n\n### package.json\n\n~~~json\n{ "scripts": { "start": "node a.js" } }\n~~~\n\n~~~bash\nnpm start\n~~~\n';
const COURSE = { "course.md": "---\ncredits: x\n---\n\n# Web Development\n", "topic-1/book-1/01.md": LAB, "topic-2/book-2/01.md": LAB, "topic-2/book-2/02.Exercises.md": LAB };

async function run(args: string[], pretend: Pretend = { app: () => () => "Home" }, io: Partial<LabCheckIo> = {}) {
  const cwd = io.cwd ?? folderOf();
  let out = "";
  let err = "";
  const status = await runLabCheck(args, { out: (text) => (out += text), err: (text) => (err += text), cwd, platform: "linux", machine: () => pretendMachine(pretend), ...io });
  return { status, out, err, cwd };
}

describe("the arguments of tutors lab-check", () => {
  it("reads a folder and its options", () => {
    expect(parseLabCheckArgs([])).toEqual({ dir: ".", only: [], read: false, out: "lab-check-report" });
    expect(parseLabCheckArgs(["web", "--only", "0-1,0-2", "--only=0-3", "--read", "--out=a=b"])).toEqual({ dir: "web", only: ["0-1", "0-2", "0-3"], read: true, out: "a=b" });
  });

  it.each([
    [["--fix"], 'Unknown option "--fix". '],
    [["-x"], 'Unknown option "-x". '],
    [["a", "b"], "Give one folder, not two. "],
    [["--out"], "--out needs a value. "],
    [["--only", "--read"], "--only needs a value. "],
    [["--out="], "--out needs a value. "]
  ])("explains what is wrong with %j", async (args, message) => {
    expect(parseLabCheckArgs(args)).toBe(message + labCheckUsage);
    expect(await run(args)).toMatchObject({ status: 3, out: "", err: message + labCheckUsage });
  });
});

describe("tutors lab-check", () => {
  it("checks each lab, writes the reports and leaves nothing else behind", async () => {
    const cwd = folderOf(COURSE);
    const before = readdirSync(tmpdir()).filter((name) => name.startsWith("tutors-lab-check-") && !name.startsWith("tutors-lab-check-test-"));
    const { status, out, err } = await run(["."], undefined, { cwd });
    expect(err).toBe("");
    expect(status).toBe(0);
    expect(out).toBe(
      `01\n  01  Site\n01\n  01  Site\n\nA student can follow both labs from start to finish. Every step was carried out in a clean project.\nReport: ${join(cwd, "lab-check-report/report.html")}\n`
    );
    const report = JSON.parse(readFileSync(join(cwd, "lab-check-report/report.json"), "utf8"));
    expect(report).toMatchObject({ course: "Web Development", node: process.version, source: null, total: 2, labs: [{ id: "topic-1/book-1" }, { id: "topic-2/book-2" }] });
    expect(Math.abs(Date.now() - Date.parse(report.checked))).toBeLessThan(60_000);
    expect(readFileSync(join(cwd, "lab-check-report/report.md"), "utf8")).toContain("# Lab check: Web Development");
    expect(readFileSync(join(cwd, "lab-check-report/report.html"), "utf8")).toContain("<title>Lab check: Web Development</title>");
    const after = readdirSync(tmpdir()).filter((name) => name.startsWith("tutors-lab-check-") && !name.startsWith("tutors-lab-check-test-"));
    expect(after.filter((name) => !before.includes(name))).toEqual([]);
  });

  it("exits with 1 when it finds problems, and adds them to a summary", async () => {
    const summary = join(folderOf({ "summary.md": "Before\n" }), "summary.md");
    const { status, out, cwd } = await run([folderOf(COURSE), "--only", "book-2", "--out", "report"], { app: () => "Error: it stopped" }, { summary });
    expect(status).toBe(1);
    expect(out).toContain("Something needs a look in this lab. 1 problem needs checking by hand, because no fix was found. This is 1 of the 2 labs in this course.\n");
    expect(readFileSync(summary, "utf8")).toMatch(/^Before\n# Lab check: Web Development\n[\s\S]+This is 1 of the 2 labs/);
    expect(readdirSync(join(cwd, "report")).sort()).toEqual(["report.html", "report.json", "report.md"]);
  });

  it("exits with 1 when only the finished project no longer runs", async () => {
    const root = folderOf({ "book-1/01.md": "# One\n", "book-1/archives/one.zip": zipSync({ "package.json": strToU8('{ "scripts": { "start": "x" } }') }) });
    const { status, out } = await run([root], { app: () => "Error: it stopped" });
    expect(status).toBe(1);
    expect(out).toContain("The finished project students can download doesn't run in 1 lab.");
  });

  it("starts a lab from the one before it even when only the later one is checked", async () => {
    const notes = "~~~bash\nnpm start\n~~~\n";
    const { out } = await run([folderOf({ "book-1/01.md": LAB, "book-2/01.md": notes }), "--only", "book-2"]);
    expect(out).toContain("01  01");
  });

  it("with --read says what each step asks for, and runs nothing", async () => {
    const notes =
      "# Site\n\n~~~bash\nnpm i\n~~~\n\nIt will fail.\n\n### a.js\n\nOn windows machines:\n\n~~~bash\nx\n~~~\n\n~~~js\nconst a = 1;\n~~~\n\nThe tests should pass.\n\nTry this.\n\n## Look\n\n~~~js\na()\n~~~\n\nThis is in package.json already:\n\n~~~json\n{ }\n~~~\n";
    const machine = () => {
      throw new Error("nothing should run");
    };
    const { status, out, cwd } = await run(
      [folderOf({ "book-1/01.md": notes, "book-2/01.md": "# Two\n", "book-2/02.Solutions.md": notes }), "--read"],
      {},
      { machine, platform: "win32" }
    );
    expect(status).toBe(0);
    expect(out).toBe(`01
  01, line 3: run     npm i (expected to fail)
  01, line 13: skip    Windows only
  01, line 17: edit    a.js
  01, line 21: try     the tests
  01, line 27: edit    the file already open
  01, line 33: compare package.json
  01, line 23: try     the app

01
`);
    expect(existsSync(join(cwd, "lab-check-report"))).toBe(false);
  });

  it("says why it could not check anything", async () => {
    expect(await run(["no-such-folder"])).toMatchObject({ status: 3, err: "Couldn't read the course folder no-such-folder.\n" });
    expect(await run([join(folderOf(COURSE), "course.md")])).toMatchObject({ status: 3 });
    const empty = folderOf({ "course.md": "" });
    expect(await run([empty])).toMatchObject({ status: 3, err: `No labs found in ${empty}. A lab's folder name starts with "book".\n` });
    expect(await run([folderOf(COURSE), "--only", "x,y"])).toMatchObject({ status: 3, err: "No lab's folder name contains x or y.\n" });
    expect((await run([folderOf(COURSE)], {}, { platform: "win32" })).err).toBe("tutors lab-check runs on macOS and Linux. On Windows, run it in WSL or in GitHub Actions.\n");
    const busy = await run([folderOf(COURSE)], { app: () => () => "Home", busyPorts: [3000] });
    expect(busy).toMatchObject({ status: 3, err: "Couldn't finish the check: Something is already using port 3000. Stop it and try again.\n" });
    expect(existsSync(join(busy.cwd, "lab-check-report"))).toBe(false);
  });

  it("names a course after its folder when course.md has no title", async () => {
    const root = folderOf({ "book-1/01.md": LAB });
    const { cwd } = await run([root]);
    expect(JSON.parse(readFileSync(join(cwd, "lab-check-report/report.json"), "utf8")).course).toBe(basename(root));
  });

  it("knows where a clone of the notes is on GitHub", () => {
    const root = folderOf({ "course.md": "# A", "labs/book-1/01.md": "" });
    expect(sourceOf(root)).toBeNull();
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", root, "-c", "user.name=a", "-c", "user.email=a@b.ie", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();
    git("init", "-q");
    git("remote", "add", "origin", "git@github.com:a-b/web.dev.git");
    expect(sourceOf(root)).toBeNull();
    git("add", ".");
    git("commit", "-qm", "notes");
    const commit = git("rev-parse", "HEAD");
    expect(sourceOf(root)).toBe(`https://github.com/a-b/web.dev/blob/${commit}/`);
    expect(sourceOf(join(root, "labs"))).toBe(`https://github.com/a-b/web.dev/blob/${commit}/labs/`);
    git("remote", "set-url", "origin", "https://example.com/a/b");
    expect(sourceOf(root)).toBeNull();
  });
});
