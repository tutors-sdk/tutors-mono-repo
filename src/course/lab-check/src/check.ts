import { existsSync, rmSync } from "node:fs";
import { join, posix } from "node:path";
import { explain, keyLine, missingSettings, versionsNoted, type Drift, type Fix } from "./explain.ts";
import { fromFinished } from "./finished.ts";
import type { Machine } from "./machine.ts";
import { contained, hasGap } from "./merge.ts";
import { place, type Spot } from "./place.ts";
import { todos, type EditTodo, type RunTodo, type TryTodo } from "./plan.ts";
import { lookalike, Project } from "./project.ts";
import { missingFiles, type Files, type Lab, type Step } from "./read.ts";
import { walkThrough, type PageProblem, type Visit } from "./walk.ts";

export interface Fault {
  title: string;
  why: string | null;
  /** What the student sees. */
  evidence: string;
  /** Where in the notes to look. */
  file: string;
  line: number;
  step: string;
  /** The step the student had reached when it showed. */
  seenStep: string;
  /** The fix that was tried in a copy of the project and worked, or null when none did. */
  fix: Pick<Fix, "kind" | "text" | "before" | "after" | "file">[] | null;
  /** Whether everything worked with the fix in, rather than the step failing further on. */
  solved: boolean;
  /** How many fixes were tried. */
  tried: number;
}

export type StepName = Pick<Step, "name" | "title">;

/** Something that costs students time without stopping them. */
export interface Unclear {
  kind: "name" | "folder" | "loose" | "missing" | "setting";
  name: string;
  file?: string;
  line?: number;
  /** What the notes should perhaps have said. */
  instead?: string;
}

interface Did {
  what: "ran" | "started the app" | "failed as expected" | "edited" | "read" | "skipped" | "not followed";
  line: number;
  text: string;
  /** Pages and forms tried, when the app was started. */
  pages?: number;
}

export interface LabResult {
  id: string;
  title: string;
  startedFrom: string;
  steps: { file: string; name: string; title: string; did: Did[] }[];
  faults: Fault[];
  unclear: Unclear[];
  /** Why the check stopped before the end of the lab, or null. */
  stopped: string | null;
  /** Why the result covers only part of the lab, or null. */
  partly: string | null;
  verdict: "stuck" | "look" | "partly" | "fine";
  /** What is wrong with the finished project the lab offers for download, or null. */
  download: string | null;
}

export interface CheckOptions {
  root: string;
  /** An empty folder to work in. */
  work: string;
  machine: Machine;
  /** The lab before this one, whose finished project the student starts from. */
  previous?: Lab | null;
  /** The labs after it, whose finished projects can hold the author's later fix. */
  following?: Lab[];
  say?: (line: string) => void;
  /** The port the labs' apps use. */
  port?: number;
}

type Stage = "command" | "start" | "crash" | "page";
/** How far a failure got: a later stage means the earlier ones now work. */
const STAGES: Stage[] = ["command", "start", "crash", "page"];

interface Attempt {
  ok: boolean;
  stage: Stage;
  out: string;
  visits: Visit[];
  problems: PageProblem[];
}
type Again = (project: Project) => Promise<Attempt>;

interface Proof {
  fixes: Fix[];
  project: Project;
  now: Attempt;
}

/** One thing the notes ask for. */
interface Action {
  step: Step;
  line: number;
  command: string;
  again: Again;
  /** Whether the notes said to expect the error it printed. */
  expected?: (out: string) => boolean;
  title?: string;
}

interface Failure extends Omit<Action, "expected"> {
  outcome: Attempt;
  /** The project as it was before the command that failed. */
  before: Project;
  expected: boolean;
}

const STARTS = /^(?:npm (?:run )?(?:start|dev)\b|node (?!-)\S+)/;
/** Set-up wizards ask questions the check has no answers for. */
const WIZARD = /^(?:npm (?:create|init) (?!-y\b)\S+|npx (?:--yes |-y )?(?:sv create|create-\S+)|yarn create|pnpm create)\b/;
const NOT_FOR_US = /(?:^(?:cd|code)\b)|(?:\s(?:-g|--global)\b)/;
const DATABASE = "a MongoDB database";
const NO_DATABASE = /ECONNREFUSED[^\n]*27017|MongoServerSelectionError|MongooseServerSelectionError/i;
const CRASHED = /invalid option|couldn't find (?:a|the)? ?(?:config|"?eslint)|ERR_MODULE_NOT_FOUND|Cannot find module/i;
const STYLE_PROBLEMS = /✖ \d+ problem/;
const RECORD_ID = /[0-9a-f]{8}-[0-9a-f-]{27}/g;

const folderName = (id: string) => id.replace(/[^\w.-]+/g, "_");
const isEdit = (fix: Fix) => fix.kind === "edit" || fix.kind === "finished";
const isVersion = (fix: Fix): fix is Fix & { drift: Drift } => fix.kind === "version";

const isNumber = (name: string) => /^\d+$/.test(name);

/**
 * "step 3 (Save the notes)", or the page's own name where it has one. The number is the page's; Tutors counts from the
 * introduction, so it can show the same step one higher, and the title is what tells them apart.
 */
export const stepLabel = ({ name, title }: StepName) => (isNumber(name) ? `step ${Number(name)}${title === name ? "" : ` (${title})`}` : name);

/** The same as a heading: "Step 3: Save the notes". */
export const stepTitle = ({ name, title }: StepName) => (isNumber(name) ? `Step ${Number(name)}${title === name ? "" : `: ${title}`}` : title);

/** Where the notes install a package. */
function installLine(lab: Lab, name: string): { step: Step; line: number } | null {
  for (const step of lab.steps) {
    const at = step.markdown
      .split("\n")
      .findIndex((line) => /^\s*(?:\$\s*)?npm (?:install|i)\b/.test(line) && line.split(/\s+/).some((word) => word === name || word.startsWith(`${name}@`)));
    if (at >= 0) return { step, line: at + 1 };
  }
  return null;
}

/** Mocha's name for the first test that failed: "1) deletes one user", not the "1) users" that heads its suite's. */
const firstFailingTest = (out: string) =>
  out
    .split("\n")
    .map((line) => line.trim())
    .find((line, i, lines) => line.startsWith("1) ") && !line.endsWith(":") && !lines[i + 1]?.endsWith(":"))
    ?.slice(3);

/** Follows one lab from its first step to its last and records where a student would get stuck. */
export async function checkLab(lab: Lab, options: CheckOptions): Promise<LabResult> {
  return new Student(lab, options).follow();
}

class Student {
  private readonly lab: Lab;
  private readonly root: string;
  private readonly machine: Machine;
  private readonly previous: Lab | null;
  private readonly following: Lab[];
  private readonly say: (line: string) => void;
  private readonly port: number;
  private readonly work: string;
  private readonly base: string;
  /** The folders a project is copied to, which mean nothing to the reader of an error. */
  private readonly folders: RegExp;
  private readonly noted: ReadonlyMap<string, string>;
  private readonly result: LabResult;
  private readonly known = new Set<string>();
  private readonly recent: string[] = [];
  /** The code block that last wrote each file, so a fault can be traced to its line in the notes. */
  private readonly written = new Map<string, { step: Step; line: number }>();
  private project: Project;
  private copies = 0;
  private startWith: string | null = null;
  /** The command that last worked, while nothing has changed since. */
  private works: string | null = null;

  constructor(lab: Lab, { root, work, machine, previous = null, following = [], say = () => {}, port = 3000 }: CheckOptions) {
    this.lab = lab;
    this.root = root;
    this.work = work;
    this.machine = machine;
    this.previous = previous?.finished ? previous : null;
    this.following = following;
    this.say = say;
    this.port = port;
    this.base = join(work, folderName(lab.id));
    this.folders = new RegExp(`(?:file://)?${work.replace(/[^\w]/g, "\\$&")}/(?:finished/[^/\\s'"]+|[^/]+/(?:project|before|try-\\d+))/?`, "g");
    rmSync(this.base, { recursive: true, force: true });
    this.project = new Project(join(this.base, "project"));
    this.noted = versionsNoted(lab);
    const startedFrom = this.previous ? `the finished project from ${this.previous.title}` : "an empty folder";
    this.result = { id: lab.id, title: lab.title, startedFrom, steps: [], faults: [], unclear: [], stopped: null, partly: null, verdict: "fine", download: null };
  }

  async follow(): Promise<LabResult> {
    if (this.previous) await this.startFrom(this.previous);
    for (const step of this.lab.steps) if (!this.result.stopped && !step.exercises) await this.followStep(step);
    await this.tryWholeApp();
    if (this.result.stopped) this.say(`    stopped: ${this.result.stopped}`);
    if (this.lab.finished?.["package.json"]) await this.tryDownload(this.lab.finished);
    for (const { file, line, url } of missingFiles(this.lab, this.root)) this.result.unclear.push({ kind: "missing", file, line, name: url });
    this.judge();
    return this.result;
  }

  // Running things

  private async startFrom(previous: Lab) {
    const ready = join(this.work, "finished", folderName(previous.id));
    if (existsSync(ready)) this.project = new Project(ready).copyTo(this.project.dir);
    else await this.unpackFinished(previous.finished!, this.project);
  }

  private async unpackFinished(files: Files, into: Project): Promise<Attempt> {
    into.unpack(files);
    if (into.has(".env_example") && !into.has(".env")) into.write(".env", into.read(".env_example"));
    return into.has("package.json") ? this.runIn(into, "npm install") : { ok: true, stage: "command", out: "", visits: [], problems: [] };
  }

  private async runIn(project: Project, command: string): Promise<Attempt> {
    const { ok, out } = await this.machine.run(command, project.dir);
    return { ok, stage: "command", out, visits: [], problems: [] };
  }

  /** Starts the app and tries every page and form it can reach. A link to nowhere counts only at the end of a lab. */
  private async tryApp(project: Project, command: string, everyLink = false): Promise<Attempt> {
    if (!(await this.machine.portFree(this.port))) throw new Error(`Something is already using port ${this.port}. Stop it and try again.`);
    const app = await this.machine.start(command, project.dir);
    try {
      // A script that does its work and ends has no address, and nothing is wrong with it.
      if (!app.url) return { ok: app.exitCode() === 0, stage: "start", out: app.out(), visits: [], problems: [] };
      const { visits, problems } = await walkThrough(app);
      const crashed = app.exitCode() !== null;
      await app.settle();
      const wrong = problems.filter((problem) => everyLink || problem.status !== 404);
      return { ok: !crashed && !wrong.length, stage: crashed ? "crash" : "page", out: app.out(), visits, problems: wrong };
    } finally {
      await app.stop();
    }
  }

  /** Without its database every page of an app would time out, so the check stops instead. */
  private async lacksDatabase(project: Project): Promise<boolean> {
    const uses = Object.keys(project.packageJson()?.dependencies ?? {});
    return uses.some((name) => name === "mongoose" || name === "mongodb") && (await this.machine.portFree(27017));
  }

  private async stopForDatabase(step?: Step): Promise<boolean> {
    if (!(await this.lacksDatabase(this.project))) return false;
    this.result.stopped = `${step ? `from ${stepLabel(step)} ` : ""}it needs ${DATABASE}, which the check doesn't have`;
    return true;
  }

  // Following a step

  private async followStep(step: Step) {
    const did: Did[] = [];
    this.result.steps.push({ file: step.file, name: step.name, title: step.title, did });
    this.say(`  ${step.name}  ${step.title}`);
    const cursors = new Map<string, number>();
    // A test the notes expect to fail, then the line of the change that is meant to cure it.
    let cure: { line: number | null } | null = null;
    for (const todo of todos(step)) {
      if (this.result.stopped) return;
      if (todo.do === "skip") did.push({ what: "skipped", line: todo.line, text: todo.why });
      else if (todo.do === "run") await this.followCommands(step, todo, did);
      else if (todo.do === "edit") {
        const changed = this.followEdit(step, todo, did, cursors);
        if (changed && cure) cure.line = todo.line;
      } else {
        const tried = await this.followTry(step, todo, did);
        if (tried === "failed test") cure = { line: null };
        else if (tried) cure = null;
      }
    }
    if (cure?.line && !(await this.stopForDatabase(step))) {
      const title = "The test still fails after the change that is meant to fix it";
      await this.attempt({ step, line: cure.line, command: "npm test", title, again: (project) => this.runIn(project, "npm test") }, did);
    }
  }

  private async followCommands(step: Step, todo: RunTodo, did: Did[]) {
    for (const [i, typed] of todo.commands.entries()) {
      if (this.result.stopped) return;
      if (NOT_FOR_US.test(typed)) continue;
      const command = /^npm init(?:\s+-.*)?$/.test(typed) ? "npm init -y" : typed;
      if (WIZARD.test(command)) {
        this.result.stopped = `${stepLabel(step)} uses a set-up wizard (${command}), which needs a person to answer it`;
        return;
      }
      const starts = STARTS.test(command);
      if ((starts || /\btest\b/.test(command)) && (await this.stopForDatabase(step))) return;
      const again: Again = starts ? (project) => this.tryApp(project, command) : (project) => this.runIn(project, command);
      const outcome = await this.attempt({ step, line: todo.line + 1 + i, command, again, expected: (out) => todo.fails && !CRASHED.test(out) }, did);
      if (starts && (outcome.visits.length || !outcome.ok)) this.startWith = command;
    }
  }

  private async followTry(step: Step, todo: TryTodo, did: Did[]): Promise<"failed test" | "tried" | null> {
    const scripts = this.project.packageJson()?.scripts ?? {};
    const hasTests = !!scripts.test && !scripts.test.includes("no test specified");
    const tests = hasTests && (todo.tests || (/\btests?\b/i.test(todo.text) && !scripts.start));
    if (!tests && (todo.tests || !(this.startWith ?? scripts.start))) return null;
    if (await this.stopForDatabase(step)) return null;
    const command = tests ? "npm test" : (this.startWith ?? "npm start");
    if (this.works === command && !todo.fails) return tests ? "tried" : null;
    const again: Again = tests ? (project) => this.runIn(project, command) : (project) => this.tryApp(project, command);
    const outcome = await this.attempt({ step, line: todo.line, command, again, expected: () => todo.fails }, did);
    if (todo.fails) return tests && !outcome.ok ? "failed test" : "tried";
    return tests ? "tried" : null;
  }

  /** Does one thing the notes ask for, and looks into it if it fails. */
  private async attempt(action: Action, did: Did[]): Promise<Attempt> {
    const { command, line } = action;
    const before = this.project.copyTo(join(this.base, "before"));
    const outcome = await action.again(this.project);
    this.works = outcome.ok ? command : null;
    const failed = !outcome.ok && !(command.includes("lint") && STYLE_PROBLEMS.test(outcome.out));
    const expected = failed && (action.expected?.(outcome.out) ?? false);
    if (STARTS.test(command) && (outcome.visits.length || failed))
      did.push({ what: expected ? "failed as expected" : "started the app", line, text: command, pages: outcome.visits.length });
    else did.push({ what: expected ? "failed as expected" : "ran", line, text: command });
    if (failed) await this.lookInto({ ...action, expected, outcome, before });
    return outcome;
  }

  /** @returns whether a file changed */
  private followEdit(step: Step, todo: EditTodo, did: Did[], cursors: Map<string, number>): boolean {
    const read = (text: string) => {
      did.push({ what: "read", line: todo.line, text });
      return false;
    };
    if (todo.describes) return read(`${todo.files[0]} as it should look`);
    // "Add these two lines", then the finished version of the same thing: wait for the finished version.
    const inFull = step.parts.some((part) => part.type === "code" && part.line > todo.line && part.code.length > todo.code.length && contained(part.code, todo.code));
    if (inFull && hasGap(todo.code)) return read("shown again in full further down");
    const placed = place(todo, this.project, { finished: this.lab.finished, recent: this.recent, cursors });
    if (!placed) {
      if (inFull) return read("shown again in full further down");
      did.push({ what: "not followed", line: todo.line, text: todo.code.trim().split("\n")[0].slice(0, 80) });
      return false;
    }
    const { path, how, text, at } = placed;
    for (const spot of placed.unsure) this.noteUnclear(spot, todo, step);
    if (todo.loose) this.result.unclear.push({ kind: "loose", file: step.file, line: todo.line, name: path });
    if (this.recent.includes(path)) this.recent.splice(this.recent.indexOf(path), 1);
    this.recent.unshift(path);
    if (how === "same") return read(path);
    this.works = null;
    this.project.write(path, text.endsWith("\n") ? text : `${text}\n`);
    if (at) cursors.set(path, at);
    if (how === "whole") this.written.set(path, { step, line: todo.line });
    did.push({ what: "edited", line: todo.line, text: path });
    return true;
  }

  private noteUnclear({ said, path, from }: Spot, { line }: EditTodo, step: Step) {
    const note = (kind: Unclear["kind"], instead: string) => this.result.unclear.push({ kind, file: step.file, line, name: said, instead });
    if (from === "slip") {
      note("name", posix.basename(path));
      return;
    }
    const hidden = posix.basename(path).startsWith(".") && this.lab.finished && !(path in this.lab.finished);
    const like = from === "guess" || hidden ? lookalike(said, this.lab.finished) : null;
    if (like) note("name", posix.basename(like));
    else if (from !== "said" && from !== "project") {
      const folder = posix.basename(posix.dirname(path));
      const prose = step.parts.map((part) => (part.type === "code" ? "" : part.text)).join(" ");
      if (folder === "." || !new RegExp(`\\b${folder}\\b`, "i").test(prose)) note("folder", path);
    }
  }

  // Looking into a failure

  private evidenceOf({ problems, out }: Attempt): string {
    const problem = problems.at(0);
    if (problem?.status === 404) return `404 for ${problem.url}`;
    if (problem?.status === 310) return "the browser is sent round in circles and never gets a page";
    if (problem && !problem.out.trim()) return problem.status ? `${problem.status} error, with nothing printed in the terminal` : problem.text;
    return keyLine(problem?.out ?? out)
      .replace(RECORD_ID, ":id")
      .replace(this.folders, "")
      .slice(0, 320);
  }

  /** Tries each fix on a copy, as the student would, and keeps the first that works, or else the first that gets further. */
  private async prove(before: Project, fixes: Fix[], was: Attempt, again: Again): Promise<Proof | null> {
    let part = null as Proof | null;
    const attempt = async (list: Fix[]): Promise<Proof | null> => {
      const copy = before.copyTo(join(this.base, `try-${++this.copies}`));
      for (const fix of list) await fix.apply(copy, (command) => this.machine.run(command, copy.dir));
      const now = await again(copy);
      const proof = { fixes: list, project: copy, now };
      if (now.ok) return proof;
      const further = STAGES.indexOf(now.stage) > STAGES.indexOf(was.stage) || (list.every((fix) => fix.kind === "edit") && this.evidenceOf(now) !== this.evidenceOf(was));
      if (further && !part) part = proof;
      else rmSync(copy.dir, { recursive: true, force: true });
      return null;
    };
    for (const fix of fixes) {
      const done = await attempt([fix]);
      if (done) return done;
      if (part && fix.kind !== "version") return part;
    }
    const versions = fixes.filter(isVersion);
    if (!part && versions.length > 1) return (await attempt(versions)) ?? part;
    return part;
  }

  private async lookInto(failure: Failure, depth = 0): Promise<void> {
    const { outcome, before, again, expected } = failure;
    if (NO_DATABASE.test(outcome.out)) {
      this.result.stopped = `it needs ${DATABASE}, which the check doesn't have`;
      return;
    }
    const cause = explain(outcome.out, before, this.noted);
    const evidence = this.evidenceOf(outcome);
    if (this.known.has(cause.title ?? evidence) || this.known.has(evidence)) return;
    const theirs = fromFinished(evidence, before, [this.lab, ...this.following]);
    // The author's own later version of the line the error complains about beats going back to an old package.
    const versions = cause.fixes.filter(isVersion);
    const fixes = [...cause.fixes.filter((fix) => !isVersion(fix)), ...theirs.filter((fix) => fix.pointed), ...versions, ...(expected ? [] : theirs.filter((fix) => !fix.pointed))];
    const proof = await this.prove(before, fixes, outcome, again);
    // Where the notes say to expect an error, only a different one with a fix to show for it is worth raising.
    if (expected && (!proof || outcome.stage === "page")) return;
    this.known.add(cause.title ?? evidence).add(evidence);

    let { title, why } = cause;
    title ??= failure.title ?? null;
    const failing = failure.command.includes("test") ? firstFailingTest(outcome.out) : undefined;
    if (failing && !title) title = `A test fails: "${failing}"`;
    else if (failing && !proof) why ??= `The test is "${failing}".`;

    let at = { step: failure.step, line: failure.line };
    if (proof?.fixes.every(isVersion)) {
      const changed = proof.fixes.map((fix) => fix.drift);
      title = changed.length === 1 ? `${changed[0].name} has changed since this was written` : "Several packages have changed since this was written";
      why = changed.map(({ name, was, now }) => `The notes were written with ${name} ${was}. Students now get ${now}.`).join(" ");
      at = installLine(this.lab, changed[0].name) ?? at;
    }
    const edit = proof?.fixes.find(isEdit);
    if (edit?.from) {
      const older = edit.pointed && versions.length ? await this.prove(before, versions, outcome, again) : null;
      const [change] = older?.fixes.length === 1 ? versions.filter((fix) => fix === older.fixes[0]) : [];
      if (change) {
        const { name, was, now } = change.drift;
        title = `${name} has changed since this was written`;
        why = `This worked with ${name} ${was}. Students now get ${now}, which doesn't accept it. The finished project for ${edit.from} already has the new way.`;
      } else why ??= `The finished project for ${edit.from === this.lab.title ? "this lab" : edit.from} does it differently from the notes.`;
    }
    const block = edit?.file ? this.written.get(edit.file) : undefined;
    if (block) at = { step: block.step, line: block.line + (edit?.row ?? 1) };

    title ??= titleFor(failure);
    const fix = proof?.fixes.map(({ kind, text, before: from, after, file }) => ({ kind, text, before: from, after, file })) ?? null;
    this.result.faults.push({
      title,
      why,
      evidence,
      file: at.step.file,
      line: at.line,
      step: at.step.name,
      seenStep: failure.step.name,
      fix,
      solved: proof?.now.ok ?? false,
      tried: fixes.length
    });
    this.say(`    ✗ ${title}: ${evidence}`);
    this.say(proof ? `      fix: ${proof.fixes.map((one) => one.text).join(" and ")} (tried, ${proof.now.ok ? "works" : "gets past this"})` : "      no fix found");
    if (!proof) return;
    this.project = proof.project;
    if (!proof.now.ok && depth < 4) await this.lookInto({ ...failure, title: undefined, outcome: proof.now, before: this.project.copyTo(join(this.base, "before")) }, depth + 1);
  }

  // The end of the lab

  private async tryWholeApp() {
    const last = this.lab.steps.findLast((step) => !step.exercises);
    const command = this.startWith ?? (this.project.packageJson()?.scripts?.start ? "npm start" : null);
    if (this.result.stopped || !last || (await this.stopForDatabase()) || !command) return;
    await this.attempt({ step: last, line: 1, command, again: (project) => this.tryApp(project, command, true) }, this.result.steps.at(-1)!.did);
    if (this.known.has("The settings file and the code use different names")) return;
    for (const { name, file, alike } of missingSettings(this.project)) if (alike) this.result.unclear.push({ kind: "setting", name: alike, instead: name, file });
  }

  /** Whether the finished project students can download still installs and starts. */
  private async tryDownload(files: Files) {
    const dir = join(this.work, "finished", folderName(this.lab.id));
    rmSync(dir, { recursive: true, force: true });
    const project = new Project(dir);
    let outcome = await this.unpackFinished(files, project);
    if (await this.lacksDatabase(project)) return;
    if (outcome.ok) outcome = await this.tryApp(project, project.packageJson()?.scripts?.start ? "npm start" : "npm run dev");
    if (!outcome.ok && !NO_DATABASE.test(outcome.out)) this.result.download = this.evidenceOf(outcome);
    this.say(`  The finished project ${this.result.download ? `doesn't run: ${this.result.download}` : "installs and runs"}`);
  }

  private judge() {
    const did = this.result.steps.flatMap((step) => step.did);
    const count = (...kinds: Did["what"][]) => did.filter((one) => kinds.includes(one.what)).length;
    const lost = count("not followed");
    const code = count("edited", "read", "not followed");
    if (this.result.stopped) this.result.partly = `it stopped early: ${this.result.stopped}`;
    else if (!count("ran", "started the app", "failed as expected")) this.result.partly = "it has no commands or app to run";
    else if (lost > 2 && lost > code / 5) this.result.partly = `${lost} of its ${code} pieces of code couldn't be followed`;
    if (this.result.faults.some((fault) => fault.fix)) this.result.verdict = "stuck";
    else if (this.result.faults.length || this.result.download) this.result.verdict = "look";
    else if (this.result.partly) this.result.verdict = "partly";
  }
}

function titleFor({ command, outcome: { stage, problems } }: Failure): string {
  const [problem] = problems;
  if (problem?.status === 404) return `A link goes to a page that doesn't exist: ${problem.url}`;
  if (problem) return `${problem.method === "POST" ? "Submitting the form to" : "Opening"} ${problem.url.replace(RECORD_ID, "…")} fails`;
  return stage === "command" ? `${command} fails` : "The app doesn't start";
}
