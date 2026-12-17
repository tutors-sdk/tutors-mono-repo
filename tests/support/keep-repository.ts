/**
 * No test renames, deletes or overwrites the repository's own files (runway tier B).
 *
 * Loaded as a Vitest setup file, so it applies to every test file. Renaming or removing a file git tracks, or a folder
 * that holds one, overwriting a tracked file, or adding a file at the top of the repository fails with a
 * RepositoryChangeError. Scratch folders under the system temp folder, and anything git does
 * not track (node_modules, reports, build output), are untouched by the guard.
 *
 * The mutation runs need this. Stryker runs in place, in the repository, so a mutant that drops a command's folder
 * argument runs that command on "." instead: `tutors validate --fix` there renamed src/ to topic-src/ and tests/ to
 * topic-tests/, and the nightly mutation run then stopped with "vitest alias ... points at src/course/model/src/tutors.ts,
 * which does not exist" (Nightly 49913465507). With the guard the mutant's test fails, so the mutant is killed and the
 * repository is left as it was. tests/support/only-in.ts does the same for the tests that can pass the CLIs an `open`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Under a DOM environment import.meta.url is not a file: URL; Vitest gives every module __dirname.
export const REPOSITORY = resolve(typeof __dirname === "string" ? __dirname : fileURLToPath(new URL(".", import.meta.url)), "../..");

export class RepositoryChangeError extends Error {
  constructor(via: string, path: string) {
    super(`Blocked ${via} of ${path}: a test may not rename, delete or overwrite the repository's own files (tests/support/keep-repository.ts).`);
    this.name = "RepositoryChangeError";
  }
}

const fold = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);

let tracked: Set<string> | undefined;

/** Every tracked file, and every folder above one, repository-relative with "/" separators. Empty without git. */
function trackedPaths(): Set<string> {
  if (tracked) return tracked;
  tracked = new Set();
  let files: string[];
  try {
    files = execFileSync("git", ["ls-files", "-z"], { cwd: REPOSITORY, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
      .split("\0")
      .filter(Boolean);
  } catch {
    return tracked;
  }
  tracked.add("");
  for (const file of files) {
    const parts = fold(file).split("/");
    for (let i = 1; i <= parts.length; i++) tracked.add(parts.slice(0, i).join("/"));
  }
  return tracked;
}

/** `target` relative to the repository with "/" separators, or undefined when it is outside it. */
function inRepository(target: unknown): string | undefined {
  let path: string;
  if (typeof target === "string") path = target;
  else if (target instanceof URL) path = fileURLToPath(target);
  else if (Buffer.isBuffer(target)) path = target.toString();
  else return undefined;
  const rel = relative(REPOSITORY, resolve(path));
  if (rel.startsWith("..") || isAbsolute(rel)) return undefined;
  // Vitest writes and removes snapshot files under --update.
  if (rel.endsWith(".snap")) return undefined;
  return fold(rel.split(sep).join("/"));
}

/** Whether renaming or removing `target` would change a file git tracks. Exported for the guard's own tests. */
export function isRepositoryPath(target: unknown): boolean {
  const rel = inRepository(target);
  return rel !== undefined && trackedPaths().has(rel);
}

/**
 * Whether writing `target` would overwrite a tracked file or add a file at the top of the repository, where a command
 * run on "." writes (`tutors validate --fix` adds netlify.toml). Exported for the guard's own tests.
 */
export function isRepositoryWrite(target: unknown): boolean {
  const rel = inRepository(target);
  return rel !== undefined && (!rel.includes("/") || trackedPaths().has(rel));
}

type Fn = ((...args: unknown[]) => unknown) & { __keepRepository?: boolean };

/**
 * Wraps `module[name]` so a call is refused when `blocked` picks out one of its arguments. It fails the way its API
 * fails: a throw, a rejected promise, or an error passed to its callback.
 */
function guard(module: object, name: string, api: "sync" | "callback" | "promise", blocked: (args: unknown[]) => unknown) {
  const record = module as Record<string, Fn>;
  const original = record[name];
  if (typeof original !== "function" || original.__keepRepository) return;
  const via = module === fs.promises ? `fs.promises.${name}` : `fs.${name}`;
  const guarded = function (this: unknown, ...args: unknown[]) {
    const path = blocked(args);
    if (path === undefined) return original.apply(this, args);
    const error = new RepositoryChangeError(via, String(path));
    if (api === "promise") return Promise.reject(error);
    const callback = args.at(-1);
    if (api === "callback" && typeof callback === "function") return void process.nextTick(callback, error);
    throw error;
  } as Fn;
  guarded.__keepRepository = true;
  record[name] = guarded;
}

const removed = (args: unknown[]) => (isRepositoryPath(args[0]) ? args[0] : undefined);
const renamed = (args: unknown[]) => args.slice(0, 2).find(isRepositoryPath);
const written = (args: unknown[]) => (isRepositoryWrite(args[0]) ? args[0] : undefined);
const copied = (args: unknown[]) => (isRepositoryWrite(args[1]) ? args[1] : undefined);

for (const name of ["rmSync", "rmdirSync", "unlinkSync"]) guard(fs, name, "sync", removed);
for (const name of ["rm", "rmdir", "unlink"]) guard(fs, name, "callback", removed);
for (const name of ["rm", "rmdir", "unlink"]) guard(fs.promises, name, "promise", removed);
guard(fs, "renameSync", "sync", renamed);
guard(fs, "rename", "callback", renamed);
guard(fs.promises, "rename", "promise", renamed);
guard(fs, "writeFileSync", "sync", written);
guard(fs, "writeFile", "callback", written);
guard(fs.promises, "writeFile", "promise", written);
guard(fs, "copyFileSync", "sync", copied);
// Named ESM imports of node:fs are snapshots; refresh them so `import { renameSync } from "node:fs"` is guarded too.
syncBuiltinESMExports();
