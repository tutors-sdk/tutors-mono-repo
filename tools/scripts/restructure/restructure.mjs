#!/usr/bin/env node
// Moves this repository into the rung 10 layout (docs/REPO-RESTRUCTURE.md) and rewrites what points at the moved
// files. Run it from the root of a clean checkout, on main or on a branch:
//
//   node tools/scripts/restructure/restructure.mjs            # move, then rewrite
//   node tools/scripts/restructure/restructure.mjs move       # only git's renames: no file content changes
//   node tools/scripts/restructure/restructure.mjs rewrite    # only the references (after move)
//   node tools/scripts/restructure/restructure.mjs check      # list mentions of old paths still left, change nothing
//
// Options: --repo <dir> (default: the current directory), --dry-run (say what would change), --allow-dirty.
//
// Running it twice changes nothing the second time. It stages what it changes and commits nothing. Afterwards run
// `pnpm install`: node_modules, build output and other untracked files stay in the old folders, and the program
// lists the old folders it could not remove.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EDITS, applyEdits } from "./edits.mjs";
import { moves, toNew } from "./path-map.mjs";
import { rewriteLockfile, rewriteText, treesFor } from "./rewrite.mjs";

const say = (line) => process.stdout.write(`${line}\n`);
const shout = (line) => process.stderr.write(`${line}\n`);

/** Files kept as they are: history, records of what shipped, and this program's own map and tests. */
export const FROZEN = [
  /^CHANGELOG\.md$/,
  /^proposal\.md$/,
  // A history of the project: what was where, when.
  /^docs\/guides\/evolution\/tutors-revolution\.md$/,
  /^release\/claims\//,
  /^docs\/REPO-RESTRUCTURE\.md$/,
  /^docs\/REPO-STRUCTURE-PROPOSAL\.md$/,
  /^tests\/conformance\/shipped-contract-migrations\.txt$/,
  // Merged migrations and contracts are never edited (tools/scripts/checks/migrations.ts), not even a comment.
  /^(operate\/)?supabase\/.*\.sql$/,
  /^tests\/fixtures\/tutors-json-history\/(?!build\.mts$)/,
  /^tests\/unit\/restructure\//,
  /^tools\/scripts\/restructure\//,
  /^tools\/scripts\/lib\/layout\.(mjs|test\.ts)$/,
  /^\.git-blame-ignore-revs$/,
  /\.min\.(m?js|css)$/
];

const BINARY = /\.(png|jpe?g|gif|ico|webp|avif|bmp|pdf|zip|gz|tgz|tar|woff2?|ttf|otf|eot|mp3|mp4|webm|wasm|node|exe|jar|sqlite|db|glb|pptx?|docx?|xlsx?)$/i;

/** Old-layout mentions `check` reports: a hint for a reviewer, not a failure (history mentions old paths on purpose). */
const LEFTOVER =
  /(?:^|[^\w.@/$-]|(?<![\w.])\.\/)(apps\/(?:reader|catalogue|live|time|validator)|packages\/(?:jsr|svelte|npm|jsr-forward)|scripts\/(?:checks|release|lib)|(?:deploy|observability|supabase)\/[a-z]|etc\/[a-z]|guides\/[A-Za-z]|learning-objects\/(?:content|layout|structure))/;

function git(repo, args, input) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", input, maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }); // NOSONAR javascript:S4036 repo tooling runs the developer's or CI runner's own git
}

const frozen = (path) => FROZEN.some((pattern) => pattern.test(path));

/** The tracked files: [mode, object, path], stage 0 only. Throws on a merge in progress. */
function indexEntries(repo) {
  const out = git(repo, ["ls-files", "-s", "-z"]);
  const entries = [];
  for (const record of out.split("\0").filter(Boolean)) {
    const [info, path] = record.split("\t");
    const [mode, object, stage] = info.split(" ");
    if (stage !== "0") throw new Error(`${path} is unmerged: finish the merge first`);
    entries.push({ mode, object, path });
  }
  return entries;
}

/** Remove `dir` and its parents up to the root while they are empty. */
function pruneEmpty(repo, dir) {
  for (let d = dir; d && d !== "."; d = dirname(d)) {
    const abs = join(repo, d);
    if (!existsSync(abs) || readdirSync(abs).length > 0) return;
    rmdirSync(abs);
  }
}

/** Step 1: git renames only. The index entries keep their objects, so every rename is a 100% rename. */
export function move(repo, { dryRun = false, log = say } = {}) {
  const entries = indexEntries(repo);
  const tracked = new Set(entries.map((e) => e.path));
  const planned = entries.filter((e) => moves(e.path)).map((e) => ({ ...e, to: toNew(e.path) }));
  const clashes = planned.filter((p) => tracked.has(p.to) && !moves(p.to));
  if (clashes.length) throw new Error(`these files are in the way of the move:\n${clashes.map((p) => `  ${p.path} -> ${p.to}`).join("\n")}`);
  log(`move: ${planned.length} files`);
  if (dryRun || planned.length === 0) return planned;

  const zero = "0".repeat(entries[0].object.length);
  const info = planned.flatMap((p) => [`0 ${zero}\t${p.path}`, `${p.mode} ${p.object} 0\t${p.to}`]).join("\n") + "\n";
  for (const p of planned) {
    const from = join(repo, p.path);
    const to = join(repo, p.to);
    if (!existsSync(from)) continue; // deleted in the working tree: the index still moves it
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  }
  git(repo, ["update-index", "--index-info"], info);
  const left = new Set();
  for (const p of planned) {
    pruneEmpty(repo, dirname(p.path));
    if (existsSync(join(repo, dirname(p.path))))
      left.add(
        p.path
          .split("/")
          .slice(0, p.path.startsWith("packages/") ? 3 : 1)
          .join("/")
      );
  }
  const untracked = [...left].filter((d) => existsSync(join(repo, d)) && statSync(join(repo, d)).isDirectory());
  if (untracked.length) log(`move: untracked files (node_modules, build output, ...) are still in ${untracked.join(", ")}; delete them and run pnpm install`);
  return planned;
}

/** Step 2: rewrite references in every tracked text file, then the edits no pattern can make. */
export function rewrite(repo, { dryRun = false, log = say } = {}) {
  const paths = indexEntries(repo).map((e) => e.path);
  const stray = paths.filter(moves);
  if (stray.length) throw new Error(`run the move step first: ${stray.length} files are still in the old layout, e.g. ${stray[0]}`);
  const trees = treesFor(paths);
  const changed = [];
  let references = 0;
  for (const path of paths) {
    if (frozen(path) || BINARY.test(path)) continue;
    const abs = join(repo, path);
    if (!existsSync(abs)) continue;
    const buffer = readFileSync(abs);
    if (buffer.includes(0)) continue;
    const before = buffer.toString("utf8");
    let after;
    if (path === "pnpm-lock.yaml") after = rewriteLockfile(before);
    else {
      const result = rewriteText(path, before, trees);
      references += result.changes.length;
      after = result.text;
    }
    after = applyEdits(path, after, log);
    if (after !== before) {
      changed.push(path);
      if (!dryRun) writeFileSync(abs, after);
    }
  }
  const missing = EDITS.filter((e) => !paths.includes(e.file)).map((e) => e.file);
  if (missing.length) log(`rewrite: edits for files that are not here: ${[...new Set(missing)].join(", ")}`);
  log(`rewrite: ${references} references in ${changed.length} files`);
  if (!dryRun && changed.length) git(repo, ["add", "--", ...changed]);
  return changed;
}

/** Mentions of old paths still in the tree, for a reviewer to read. */
export function check(repo, { log = say } = {}) {
  const found = [];
  for (const { path } of indexEntries(repo)) {
    if (frozen(path) || BINARY.test(path) || path === "pnpm-lock.yaml") continue;
    const abs = join(repo, path);
    if (!existsSync(abs)) continue;
    const buffer = readFileSync(abs);
    if (buffer.includes(0)) continue;
    buffer
      .toString("utf8")
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (LEFTOVER.test(line)) found.push(`${path}:${i + 1}: ${line.trim().slice(0, 160)}`);
      });
  }
  for (const line of found) log(line);
  log(`check: ${found.length} lines mention an old path`);
  return found;
}

function main(argv) {
  const args = [...argv];
  const flag = (name) => {
    const i = args.indexOf(name);
    if (i < 0) return false;
    args.splice(i, 1);
    return true;
  };
  const option = (name) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const [, value] = args.splice(i, 2);
    return value;
  };
  const dryRun = flag("--dry-run");
  const allowDirty = flag("--allow-dirty");
  const repo = resolve(option("--repo") ?? ".");
  const step = args[0] ?? "all";
  if (!["all", "move", "rewrite", "check"].includes(step) || args.length > 1) {
    shout("usage: restructure.mjs [all|move|rewrite|check] [--repo <dir>] [--dry-run] [--allow-dirty]");
    return 2;
  }
  const root = git(repo, ["rev-parse", "--show-toplevel"]).trim();
  if (resolve(root) !== repo) {
    shout(`run it from the repository root (${root}), or pass --repo`);
    return 2;
  }
  if (step !== "check" && !allowDirty && git(repo, ["status", "--porcelain", "--untracked-files=no"]).trim() && step !== "rewrite") {
    shout("the working tree has uncommitted changes: commit or stash them first (or pass --allow-dirty)");
    return 2;
  }
  if (step === "all" || step === "move") move(repo, { dryRun });
  if (step === "all" || step === "rewrite") {
    if (dryRun && step === "all") say("rewrite: skipped in a dry run of both steps (it needs the moved tree)");
    else rewrite(repo, { dryRun });
  }
  if (step === "check") check(repo);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    shout(`restructure: ${error.message}`);
    process.exitCode = 1;
  }
}
