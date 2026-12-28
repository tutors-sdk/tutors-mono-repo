import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import type { Files } from "./read.ts";

const { basename, extname } = posix;

export interface PackageJson {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  version?: string;
}

/** The folder a student works in. The notes and downloads can only write inside it. */
export class Project {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = resolve(dir);
    mkdirSync(this.dir, { recursive: true });
  }

  path(name: string): string {
    const full = resolve(this.dir, name);
    if (full !== this.dir && !full.startsWith(this.dir + sep)) throw new Error(`"${name}" is outside the project folder`);
    return full;
  }

  has(name: string): boolean {
    return existsSync(this.path(name));
  }

  read(name: string): string {
    return readFileSync(this.path(name), "utf8");
  }

  write(name: string, content: string | Uint8Array): void {
    const path = this.path(name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }

  unpack(files: Files): void {
    for (const [name, bytes] of Object.entries(files)) this.write(name, bytes);
  }

  /** Every file but the installed packages, with forward slashes. */
  files(): string[] {
    const out: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.isFile()) out.push(relative(this.dir, path).split(sep).join("/"));
      }
    };
    walk(this.dir);
    return out.sort((a, b) => a.localeCompare(b, "en"));
  }

  packageJson(path = "package.json"): PackageJson | null {
    try {
      return JSON.parse(this.read(path)) as PackageJson | null;
    } catch {
      return null;
    }
  }

  /** The version of a package that is really installed. */
  installed(name: string): string | null {
    return this.packageJson(`node_modules/${name}/package.json`)?.version ?? null;
  }

  copyTo(dir: string): Project {
    rmSync(dir, { recursive: true, force: true });
    cpSync(this.dir, dir, { recursive: true, verbatimSymlinks: true });
    return new Project(dir);
  }
}

/**
 * How a file's place was settled. "said" and "project" are what the notes or the student's folder make plain;
 * "finished", "imports" and "guess" are worked out from elsewhere; "slip" is a file whose name is a letter away.
 */
type Source = "said" | "project" | "finished" | "imports" | "guess" | "slip";

export interface Place {
  path: string;
  from: Source;
}

const letters = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
const sameName = (a: string, b: string) => basename(a).toLowerCase() === basename(b).toLowerCase();

/** How many letters to add, drop or change to turn one name into another. */
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The file whose name the notes have a slip in: esliintrc.json, or user-model-test.js for users-model-test.js. */
function misspelt(wanted: string, present: string[], finished: string[]): Place | null {
  const alike = present.filter((path) => extname(path) === extname(wanted) && basename(path) !== wanted);
  const off = (path: string) => distance(letters(basename(path)), letters(wanted));
  const close = alike.find((path) => off(path) <= (basename(path).startsWith(".") ? 1 : 0));
  if (close) return { path: close, from: off(close) === 0 ? "project" : "slip" };
  if (letters(wanted).length < 10 || finished.some((path) => sameName(path, wanted))) return null;
  const near = alike.filter((path) => off(path) === 1);
  return near.length === 1 ? { path: near[0], from: "slip" } : null;
}

function imported(wanted: string, project: Project, present: string[]): string | null {
  for (const file of present.filter((path) => /\.[cm]?[jt]s$/.test(path))) {
    for (const [, from] of project.read(file).matchAll(/from\s*["'](\.[^"']+)["']/g)) if (sameName(from, wanted)) return posix.join(posix.dirname(file), from);
  }
  return null;
}

/**
 * Where a file goes. Notes often give only its name and show the folder in a picture, so this looks at what the
 * text says, then what exists, then the lab's finished project, then what the code imports.
 */
export function locate(name: string, project: Project, finished: Files | null): Place {
  const present = project.files();
  const done = Object.keys(finished ?? {});
  const wanted = name.replace(/^(?:\.{1,2}\/)+/, "");
  const ends = (path: string) => `/${path}`.toLowerCase().endsWith(`/${wanted.toLowerCase()}`);
  const matches = present.filter(ends);
  if (wanted.includes("/")) {
    const path = matches[0] ?? done.find(ends);
    if (path) return { path, from: matches.length ? "project" : "said" };
    const underSrc = present.some((file) => file.startsWith("src/")) && !/^(?:src|test|public)\//.test(wanted);
    return { path: underSrc ? `src/${wanted}` : wanted, from: "said" };
  }
  if (matches.length) return { path: matches[0], from: "project" };
  const slip = misspelt(wanted, present, done);
  if (slip) return slip;
  const inFinished = done.filter((path) => sameName(path, wanted));
  if (inFinished.length === 1) return { path: inFinished[0], from: inFinished[0].includes("/") ? "finished" : "said" };
  const path = imported(wanted, project, present);
  if (path) return { path, from: "imports" };
  if (/^\.|^package\.json$/.test(wanted)) return { path: wanted, from: "said" };
  const like = lookalike(wanted, finished);
  return { path: like ? posix.join(posix.dirname(like), wanted) : wanted, from: "guess" };
}

/** The finished project's file that a name in the notes looks like a slip of: .eslintrc.json for .eslint.json. */
export function lookalike(name: string, finished: Files | null): string | null {
  const base = basename(name).toLowerCase();
  const like = (path: string) => basename(path).toLowerCase() !== base && extname(path) === extname(base) && distance(letters(basename(path)), letters(base)) <= 2;
  return Object.keys(finished ?? {}).find(like) ?? null;
}
