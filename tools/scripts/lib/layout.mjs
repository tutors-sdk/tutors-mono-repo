// The two layouts a tool meets when it reads this repository at a git ref: "src" (src/<area>/<package>, from the move
// in docs/REPO-RESTRUCTURE.md on) and "packages" (apps/, packages/jsr, packages/svelte, scripts/, ...: 18.0.0 and
// every release before it). A release harness run, a generator differential or a changelog compares a ref from before
// the move with one after it, so each tool asks here where a path is in the tree it reads.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SOURCE_MOVES, toNew, toOld } from "../restructure/path-map.mjs";
import { byCodeUnit } from "./order.mjs";

/** A path from either layout, in the current one; a path of the current layout is returned as it is. */
export const currentPath = toNew;

/** The layout of a tree on disk (a checkout, or a ref materialised with git archive). */
export function layoutOfTree(tree) {
  return existsSync(join(tree, "packages/jsr")) && !existsSync(join(tree, "src/course")) ? "packages" : "src";
}

/** The layout of the repository at `ref`. */
export function layoutAt(ref, cwd) {
  const listed = execFileSync("git", ["ls-tree", "--name-only", ref, "--", "src/course"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); // NOSONAR javascript:S4036 repo tooling runs the developer's or CI runner's own git
  return listed.trim() ? "src" : "packages";
}

/** Where `path` (in the current layout) is in a tree of `layout`. */
export const pathIn = (layout, path) => (layout === "src" ? path : toOld(path));

/** The Node libraries and programs that were packages/jsr: the generators, the tutors program and what they import. */
export const NODE_PACKAGES = SOURCE_MOVES.filter(([from]) => from.startsWith("packages/jsr/"))
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([, to]) => to);

/** What git archive takes to rebuild the generators at a ref: their libraries, in that ref's layout. */
export const generatorFolders = (layout) => (layout === "src" ? ["src/course"] : ["packages/jsr"]);

/**
 * The paths `git diff --name-status -M` lists as changed, in the current layout, leaving out a file the move only
 * renamed (a 100% rename to where the path map puts it): on either side of the move it is the same file.
 * @param {string} nameStatus the diff's output, one `STATUS\tpath[\tpath]` line per file
 */
export function changedPaths(nameStatus) {
  const paths = [];
  for (const line of nameStatus.split(/\r?\n/).filter(Boolean)) {
    const [status, first, second] = line.split("\t");
    if (status.startsWith("R") || status.startsWith("C")) {
      if (status === "R100" && toNew(first) === second) continue;
      paths.push(toNew(second));
    } else paths.push(toNew(first));
  }
  return [...new Set(paths)];
}

/** Every package that moved into src/, in the current layout. */
const PACKAGES = SOURCE_MOVES.filter(([from]) => /^packages\/(jsr|svelte)\//.test(from) && !from.includes("/src/")).map(([, to]) => to);

/** The Svelte packages (what was packages/svelte): the browser code the apps import, in the current layout. */
export const SVELTE_PACKAGES = SOURCE_MOVES.filter(([from]) => from.startsWith("packages/svelte/") && !from.includes("/src/"))
  .map(([, to]) => to)
  .sort(byCodeUnit);

/** The folders to walk for the Svelte packages' files, none inside another; filter what they hold with inSveltePackage. */
export const SVELTE_ROOTS = SVELTE_PACKAGES.filter((dir) => !SVELTE_PACKAGES.some((other) => dir.startsWith(`${other}/`)));

/** Whether a repository path (posix, current layout) is in a Svelte package, and not in a Node package nested in one. */
export function inSveltePackage(path) {
  const owner = PACKAGES.filter((dir) => path.startsWith(`${dir}/`)).sort((a, b) => b.length - a.length).at(0);
  return owner !== undefined && SVELTE_PACKAGES.includes(owner);
}

/**
 * Whether an entry of src/apps is one of the SvelteKit apps. src/apps also holds the tutors command-line program
 * (src/apps/cli, a Node package, packages/jsr/tutors-cli before the move), which the checks of the apps leave out,
 * and files such as its README.
 */
export const isWebApp = (name) => name !== "cli" && !name.includes(".");
