import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import process from "node:process";
import { checkLab } from "./check.ts";
import { localMachine, type Machine } from "./machine.ts";
import { todos, type Todo } from "./plan.ts";
import { readCourse, type Lab } from "./read.ts";
import { counts, detail, headline, toMarkdown, type Report } from "./report.ts";
import { toHtml } from "./report-html.ts";

export interface LabCheckOptions {
  dir: string;
  /** Parts of lab folder names; only the labs with one of them are checked. */
  only: string[];
  /** Print what each step was understood to ask for, and run nothing. */
  read: boolean;
  out: string;
}

export const labCheckUsage = "Usage: tutors lab-check [folder] [--only <part of a lab's folder name>] [--read] [--out <folder>]\n";

/** Reads the arguments of `tutors lab-check`; returns a message instead when they are wrong. */
export function parseLabCheckArgs(args: readonly string[]): LabCheckOptions | string {
  const options: LabCheckOptions = { dir: ".", only: [], read: false, out: "lab-check-report" };
  const folders: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [name, inline] = args[i].startsWith("--") ? args[i].split(/=(.*)/s) : [args[i]];
    if (name === "--read") options.read = true;
    else if (name === "--only" || name === "--out") {
      const value = inline ?? args[++i];
      if (!value || value.startsWith("--")) return `${name} needs a value. ${labCheckUsage}`;
      if (name === "--out") options.out = value;
      else options.only.push(...value.split(",").filter(Boolean));
    } else if (name.startsWith("-")) return `Unknown option "${name}". ${labCheckUsage}`;
    else folders.push(name);
  }
  if (folders.length > 1) return `Give one folder, not two. ${labCheckUsage}`;
  return { ...options, dir: folders[0] ?? "." };
}

export interface LabCheckIo {
  out: (text: string) => void;
  err: (text: string) => void;
  /** What the labs are carried out on; tests swap in a pretend one. */
  machine?: (home: string) => Machine;
  platform?: NodeJS.Platform;
  /** Where relative folders start from. */
  cwd?: string;
  /** A file GitHub Actions shows as the run's summary. */
  summary?: string;
}

function describe(todo: Todo): string {
  switch (todo.do) {
    case "run":
      return `run     ${todo.commands.join("; ")}${todo.fails ? " (expected to fail)" : ""}`;
    case "edit":
      return `${todo.describes ? "compare" : "edit   "} ${todo.files.join(" or ") || "the file already open"}`;
    case "try":
      return `try     ${todo.tests ? "the tests" : "the app"}${todo.fails ? " (expected to fail)" : ""}`;
    case "skip":
      return `skip    ${todo.why}`;
  }
}

function understood(labs: Lab[]): string {
  const lines = labs.flatMap((lab) => [
    "",
    lab.title,
    ...lab.steps.filter((step) => !step.exercises).flatMap((step) => todos(step).map((todo) => `  ${step.name}, line ${todo.line}: ${describe(todo)}`))
  ]);
  return `${lines.slice(1).join("\n")}\n`;
}

/** The notes' address on GitHub at the commit that was checked, when the course folder is a clone of it. */
export function sourceOf(dir: string): string | null {
  const git = (...args: string[]) => {
    try {
      return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); // NOSONAR typescript:S4036 the instructor's own git, on their own clone
    } catch {
      return "";
    }
  };
  const repository = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(git("config", "--get", "remote.origin.url"))?.[1];
  const commit = git("rev-parse", "HEAD");
  return repository && commit ? `https://github.com/${repository}/blob/${commit}/${git("rev-parse", "--show-prefix")}` : null;
}

function courseTitle(root: string): string {
  const page = join(root, "course.md");
  const text = existsSync(page) ? readFileSync(page, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "") : "";
  const first = text.split("\n").find((line) => line.trim()) ?? "";
  return first.trim().replace(/^#+/, "").trim() || basename(root);
}

async function followAll(root: string, all: Lab[], chosen: Lab[], io: LabCheckIo) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "tutors-lab-check-")));
  try {
    const machine = (io.machine ?? localMachine)(join(work, "home"));
    const labs = [];
    for (const lab of chosen) {
      const at = all.indexOf(lab);
      io.out(`${lab.title}\n`);
      labs.push(await checkLab(lab, { root, work, machine, previous: all[at - 1] ?? null, following: all.slice(at + 1, at + 3), say: (line) => io.out(`${line}\n`) }));
    }
    return labs;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * `tutors lab-check`: carries out each lab in a course as a student would, and says which steps fail. It runs the
 * commands in the notes. Exit codes: 0 no problems, 1 problems, 3 the check could not run (or the arguments were wrong).
 */
export async function runLabCheck(args: readonly string[], io: LabCheckIo): Promise<0 | 1 | 3> {
  const options = parseLabCheckArgs(args);
  if (typeof options === "string") {
    io.err(options);
    return 3;
  }
  const cwd = io.cwd ?? process.cwd();
  const root = resolve(cwd, options.dir);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    io.err(`Couldn't read the course folder ${options.dir}.\n`);
    return 3;
  }
  const all = readCourse(root);
  const chosen = all.filter((lab) => !options.only.length || options.only.some((part) => lab.id.includes(part)));
  if (!chosen.length) {
    io.err(all.length ? `No lab's folder name contains ${options.only.join(" or ")}.\n` : `No labs found in ${options.dir}. A lab's folder name starts with "book".\n`);
    return 3;
  }
  if (options.read) {
    io.out(understood(chosen));
    return 0;
  }
  if ((io.platform ?? process.platform) === "win32") {
    io.err("tutors lab-check runs on macOS and Linux. On Windows, run it in WSL or in GitHub Actions.\n");
    return 3;
  }

  let report: Report;
  try {
    const labs = await followAll(root, all, chosen, io);
    report = { course: courseTitle(root), checked: new Date().toISOString(), node: process.version, source: sourceOf(root), total: all.length, labs };
  } catch (error) {
    io.err(`Couldn't finish the check: ${error instanceof Error ? error.message : String(error)}\n`);
    return 3;
  }
  const out = resolve(cwd, options.out);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(out, "report.md"), toMarkdown(report));
  writeFileSync(join(out, "report.html"), toHtml(report));
  if (io.summary) appendFileSync(io.summary, toMarkdown(report));

  io.out(`\n${headline(report)} ${detail(report)}\nReport: ${join(out, "report.html")}\n`);
  const { faults, downloads } = counts(report);
  return faults || downloads ? 1 : 0;
}
