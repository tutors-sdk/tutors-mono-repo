/** Turns a failure into plain words and a list of fixes worth trying. None is believed until it has been tried. */
import { builtinModules } from "node:module";
import { posix } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { Outcome } from "./machine.ts";
import type { Project } from "./project.ts";
import type { CodeBlock, Lab } from "./read.ts";

const { basename } = posix;

/** A package the notes were written with at one major version, and a student now gets at a later one. */
export interface Drift {
  name: string;
  was: number;
  now: string;
  dev: boolean;
}

export interface Fix {
  kind: "edit" | "command" | "version" | "finished";
  /** The fix in one line. */
  text: string;
  /** The line to change and what to change it to, when the fix is an edit to one place. */
  before?: string;
  after?: string;
  file?: string;
  row?: number;
  drift?: Drift;
  /** The lab whose finished project the fix comes from. */
  from?: string;
  /** The fix changes the very word the error complains about. */
  pointed?: boolean;
  apply: (project: Project, sh: (command: string) => Promise<Outcome>) => Promise<unknown>;
}

export interface Cause {
  title: string | null;
  why: string | null;
  fixes: Fix[];
}

export interface Setting {
  name: string;
  file: string;
  /** The same name in other capitals, where .env sets that instead. */
  alike: string | null;
}

/** The versions the author had, from the package.json listings in the notes and the finished project. */
export function versionsNoted(lab: Lab): Map<string, string> {
  const noted = new Map<string, string>();
  const take = (text: string) => {
    for (const [, name, range] of text.matchAll(/"(@?[\w./-]+)"\s*:\s*"([\^~]?\d+\.\d+\.\d[^"]*)"/g)) if (name !== "version") noted.set(name, range);
  };
  const blocks = lab.steps.flatMap((step) => step.parts).filter((part): part is CodeBlock => part.type === "code");
  for (const { code } of blocks) if (/ependencies/.test(code)) take(code);
  const finished = lab.finished?.["package.json"];
  if (finished) take(new TextDecoder().decode(finished));
  return noted;
}

const major = (version: string) => Number(/\d+/.exec(version)?.[0] ?? Number.NaN);

export function drift(project: Project, noted: ReadonlyMap<string, string>): Drift[] {
  const dev = project.packageJson()?.devDependencies ?? {};
  return [...noted].flatMap(([name, range]) => {
    const now = project.installed(name);
    return now && major(now) > major(range) ? [{ name, was: major(range), now, dev: name in dev }] : [];
  });
}

/** Settings the code reads that .env does not set. */
export function missingSettings(project: Project): Setting[] {
  if (!project.has(".env")) return [];
  const given = project
    .read(".env")
    .split("\n")
    .flatMap((line) => /^([A-Za-z_]\w*)\s*=/.exec(line.trim())?.[1] ?? []);
  const asked = new Map<string, string>();
  for (const file of project.files().filter((path) => /\.[cm]?[jt]s$/.test(path))) {
    for (const [, name] of project.read(file).matchAll(/process\.env\.([A-Za-z_]\w*)/g)) if (!asked.has(name)) asked.set(name, file);
  }
  return [...asked]
    .filter(([name]) => !given.includes(name) && !/^(?:PORT|NODE_ENV|HOST)$/.test(name))
    .map(([name, file]) => ({ name, file, alike: given.find((other) => other.toLowerCase() === name.toLowerCase()) ?? null }));
}

const parses = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

export interface BrokenJson {
  file: string;
  /** The file with its trailing commas taken out, when that is all that was wrong. */
  mended: string | null;
  row: number;
  text: string;
}

export function brokenJson(project: Project): BrokenJson | null {
  for (const file of project.files().filter((path) => path.endsWith(".json"))) {
    const text = project.read(file);
    if (!text.trim() || parses(text)) continue;
    const mended = text.replace(/,(\s*[}\]])/g, "$1");
    const row = text.slice(0, Math.max(0, text.search(/,\s*[}\]]/))).split("\n").length;
    return { file, mended: parses(mended) ? mended : null, row, text: text.split("\n")[row - 1].trim() };
  }
  return null;
}

const NPM = /^npm (?:ERR!|error) /;
const NPM_DETAILS = /^npm (?:ERR!|error) (?:code|errno|path|syscall|command|signal)\b/;

/** The line of output that says what went wrong, without the noise around it. */
export function keyLine(out: string): string {
  const lines = stripVTControlCharacters(out)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const wanted = [
    (line: string) => /^(?:Uncaught )?\w*Error(?: \[\w+\])?: /.test(line),
    (line: string) => /\bError\b.*:/.test(line) && !line.startsWith("at "),
    (line: string) => /invalid option|couldn't find|not found|cannot find/i.test(line) || (NPM.test(line) && !NPM_DETAILS.test(line))
  ];
  const line = wanted.map((test) => lines.find(test)).find(Boolean) ?? lines.at(-1) ?? "";
  return line.replace(NPM, "");
}

const list = (names: string[], word = "and") => names.join(` ${word} `);
const escaped = (text: string) => text.replace(/[^\w]/g, "\\$&");

/** Settings .env sets in other capitals than the code reads. */
function renamedSettings(slips: Setting[]): Cause {
  const names = list(slips.map((slip) => slip.name));
  return {
    title: "The settings file and the code use different names",
    why: `.env sets ${list(slips.map((slip) => slip.alike!))}, but ${basename(slips[0].file)} reads ${names}. On Mac and Linux those are different settings, so the code gets nothing. Windows treats them as the same, which hides the slip.`,
    fixes: [
      {
        kind: "edit",
        file: ".env",
        text: `In .env, write ${names}`,
        apply: async (project) =>
          project.write(
            ".env",
            slips.reduce((text, slip) => text.replace(new RegExp(`^(\\s*)${escaped(slip.alike!)}(\\s*=)`, "m"), `$1${slip.name}$2`), project.read(".env"))
          )
      }
    ]
  };
}

function mendedJson(json: BrokenJson): Cause {
  const { file, mended, row, text } = json;
  if (mended === null) return { title: `${file} isn't valid`, why: "The file can't be read as JSON.", fixes: [] };
  return {
    title: `${file} isn't valid`,
    why: "There's a comma after the last item.",
    fixes: [
      {
        kind: "edit",
        file,
        row,
        text: `In ${file}, take the comma off the end of ${text}`,
        before: text,
        after: text.replace(/,([^,]*)$/, "$1"),
        apply: async (project) => project.write(file, mended)
      }
    ]
  };
}

const packageOf = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

const install = (kind: "command" | "version", command: string, more: Partial<Fix> = {}): Fix => ({ kind, text: command, ...more, apply: (_project, sh) => sh(command) });

/** @param out what the command or the app printed */
export function explain(out: string, project: Project, noted: ReadonlyMap<string, string> = new Map()): Cause {
  const json = brokenJson(project);
  if (json && (out.includes(basename(json.file)) || out.includes("JSON"))) return mendedJson(json);

  let cause: Cause = { title: null, why: null, fixes: [] };
  const settings = missingSettings(project);
  const slips = settings.filter((setting) => setting.alike);
  if (slips.length) cause = renamedSettings(slips);
  else if (settings.length) {
    const it = settings.length > 1 ? "them" : "it";
    cause.title = `Nothing sets ${list(
      settings.map((setting) => setting.name),
      "or"
    )}`;
    cause.why = `${basename(settings[0].file)} reads ${it} from .env, and the notes never say to add ${it}.`;
  }

  const lost = /Cannot find (?:package|module) '([^']+)'/.exec(out)?.[1];
  if (lost && !/^[./]/.test(lost)) {
    const name = packageOf(lost);
    if (!builtinModules.includes(name) && !project.installed(name)) {
      cause.title ??= `The step never says to install ${name}`;
      cause.why ??= `The code imports ${name}, but nothing before this point installs it.`;
      cause.fixes.push(install("command", `npm install ${name}`));
    }
  } else if (lost) cause.title ??= `The code imports a file that isn't there yet: ${basename(lost)}`;

  // Packages the output names are the likeliest to have changed under the notes.
  const named = new Set([...out.matchAll(/(?:peer|node_modules\/|from )\s*"?((?:@[\w.-]+\/)?[\w.-]+)/g)].map((match) => match[1]));
  const drifted = drift(project, noted).sort((a, b) => Number(named.has(b.name)) - Number(named.has(a.name)));
  for (const change of drifted.slice(0, 8)) cause.fixes.push(install("version", `npm install ${change.dev ? "-D " : ""}${change.name}@${change.was}`, { drift: change }));
  return cause;
}
