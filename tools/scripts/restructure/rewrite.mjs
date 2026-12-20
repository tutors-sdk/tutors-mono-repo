// Rewrites the references in one file after the move: pure functions over text, so they can be tested without git.
//
// A reference is rewritten only when it named something that existed before the move and no longer names it. That
// keeps the rewrite idempotent: run it again and every reference already resolves in the new tree, so nothing changes.
//
// Five kinds of reference, tried in this order (a span one pass rewrites is not looked at again):
//   1. links to this repository's main branch on GitHub (https://github.com/tutors-sdk/tutors-mono-repo/blob/main/...)
//   2. Markdown link targets, relative to the file
//   3. relative paths (./x, ../x), relative to the file, or for ./x in a file run from the root, to the root
//   4. package specifiers whose subpath moved (@tutors/ui-components/learning-objects/content/...)
//   5. paths from the repository root (apps/reader/..., scripts/checks/..., knip.json)
import { posix } from "node:path";
import { MOVES, ROOT_MOVES, toNew, toOld } from "./path-map.mjs";

const { dirname, join, normalize, relative } = posix;

/** Package specifiers whose subpath moved with the files behind it. */
export const SPECIFIERS = [[/@tutors\/ui-components\/learning-objects\/(content|layout|structure)(?=[/"'`*])/g, "@tutors/ui-components/$1"]];

/** Extensions an import may leave out. */
const IMPLIED = ["", ".ts", ".js", ".mjs", ".cjs", ".svelte", ".json", ".d.ts", "/index.ts", "/index.js", "/index.mjs"];

/** Characters that may close a path in prose or code without being part of it. */
const TRAILING = /(?<![)\]}>.,:;'"`*!?])[)\]}>.,:;'"`*!?]+$/;

/** `text` without what `/<stop>.*$/` removed: from the first match of `stop` on its last line (`.` stops at a line break). */
function beforeOnLastLine(text, stop) {
  const lastLine = Math.max(...["\n", "\r", "\u2028", "\u2029"].map((lineBreak) => text.lastIndexOf(lineBreak))) + 1;
  const at = text.slice(lastLine).search(stop);
  return at < 0 ? text : text.slice(0, lastLine + at);
}

/**
 * The trees a file is rewritten against.
 * @param {string[]} paths the tracked files now (after the move)
 */
export function treesFor(paths) {
  const withDirs = (files) => {
    const set = new Set([""]);
    for (const file of files) {
      set.add(file);
      for (let dir = dirname(file); dir !== "." && !set.has(dir); dir = dirname(dir)) set.add(dir);
    }
    return set;
  };
  return { oldTree: withDirs(paths.map(toOld)), newTree: withDirs(paths) };
}

/** The repository path `rel` names from `dir`, or undefined when it leaves the repository. */
function resolveIn(dir, rel) {
  const path = normalize(join(dir, rel));
  if (path === ".") return "";
  if (path === ".." || path.startsWith("../") || path.startsWith("/")) return undefined;
  return path.replace(/\/$/, "");
}

/**
 * The longest leading part of `token` that names a path in `tree` from `dir`.
 * @returns {{ length: number, path: string, suffix: string } | undefined} length counts characters of the token;
 *   suffix is the extension the import left out
 */
function longestExisting(token, dir, tree) {
  const segments = token.split("/");
  for (let k = segments.length; k >= 1; k--) {
    const last = segments[k - 1];
    const lastVariants = [last, beforeOnLastLine(last, /[#?]/), last.replace(TRAILING, "")].filter((v, i, all) => v && all.indexOf(v) === i);
    for (const variant of lastVariants) {
      const head = [...segments.slice(0, k - 1), variant];
      if (head.every((s) => s === "." || s === "..")) continue;
      const text = head.join("/");
      const base = resolveIn(dir, text);
      if (base === undefined) continue;
      for (const suffix of k === segments.length || variant !== last ? IMPLIED : [""]) {
        if (tree.has(base + suffix)) return { length: text.length, path: base, suffix };
      }
    }
  }
  return undefined;
}

/** `to` written relative to `dir`, keeping a leading ./ if the original had one. */
function relativeFrom(dir, to) {
  const rel = relative(dir, to);
  if (rel === "") return ".";
  return rel.startsWith("../") || rel === ".." ? rel : `./${rel}`;
}

/**
 * Rewrite one relative reference.
 * @returns {string | undefined} the new text for the matched part, or undefined to leave it
 */
function rewriteRelative(token, oldDir, newDir, trees, { rootFallback }) {
  const bases =
    rootFallback && token.startsWith("./") && newDir !== ""
      ? [
          [oldDir, newDir],
          ["", ""]
        ]
      : [[oldDir, newDir]];
  // Already right: from the file, it names something in the new tree at least as far as it did in the old one.
  const fine = longestExisting(token, newDir, trees.newTree);
  for (const [fromOld, fromNew] of bases) {
    const old = longestExisting(token, fromOld, trees.oldTree);
    if (!old) continue;
    if (fine && fine.length >= old.length) return { text: token.slice(0, fine.length), replacement: token.slice(0, fine.length) };
    const text = token.slice(0, old.length);
    // Already right: it names something in the new tree.
    const now = resolveIn(fromNew, text);
    if (now !== undefined && IMPLIED.some((s) => trees.newTree.has(now + s))) return { text, replacement: text };
    // Map the file it named, then leave out again the extension the import left out.
    const full = toNew(old.path + old.suffix);
    const target = old.suffix && full.endsWith(old.suffix) ? full.slice(0, -old.suffix.length) : full;
    return { text, replacement: relativeFrom(fromNew, target) };
  }
  return undefined;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Old paths a root-relative reference may start with, longest first. */
const ROOT_PREFIXES = [...new Set(MOVES.map(([from]) => from))].sort((a, b) => b.length - a.length);
const TOP_LEVEL = new Set(
  ROOT_MOVES.map(([from]) => from)
    .filter((from) => !from.includes("/"))
    .concat(["apps"])
);
// A folder that moved whole (scripts, deploy, apps) only as a path into it, so prose ("the four apps") is left alone.
const ROOT_PATTERN = new RegExp(
  `(${ROOT_PREFIXES.map((p) => (TOP_LEVEL.has(p) && !/\.[a-z]+$/i.test(p) ? `${escape(p)}(?=/)` : `${escape(p)}(?![\\w-]|\\.\\w)`)).join("|")})([^\\s"'\`<>|,;]*)`,
  "g"
);

/** Does `before` end in a / at the start of a line, or after a space or a quote: /apps/reader/ in CODEOWNERS? */
const rootSlash = (before) => /(^|[\s"'`([])\/$/.test(before);

/** May a root-relative path start right after `before`? */
function rootBoundary(before) {
  if (before === "") return true;
  const c = before.at(-1);
  // After a variable ($repo/, ${{ github.workspace }}/), or a leading / that may mean the root (CODEOWNERS,
  // dependabot): rootSlash, which the caller holds to a path that names a file or folder of the repository.
  if (c === "/") return afterRootVariable(before) || rootSlash(before);
  return !/[\w.@$~-]/.test(c);
}

/**
 * Whether `before` ends in a variable that holds the repository root, then a slash: $REPO_ROOT/, ${root}/,
 * ${{ github.workspace }}/. Any other variable is a folder of its own (`${PR_REPORT_DIR}/stryker.config.json` is a
 * file written there), so a path after it is not a root path.
 */
const afterRootVariable = (before) => {
  const m = before.match(/(?:\$(\w+)|\$\{\s*(\w+)\s*\}|\$\{\{\s*([\w.]+)\s*\}\})\/$/);
  // Its words (REPO_ROOT, repoRoot, github.workspace): PR_REPORT_DIR holds "repo" inside a word, which does not count.
  const words = (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").split(/[^A-Za-z0-9]+|(?<=[a-z0-9])(?=[A-Z])/).map((w) => w.toLowerCase());
  return words.some((w) => w === "root" || w === "repo" || w === "workspace");
};

/**
 * Rewrite the references in one file.
 * @param {string} file the file's path now
 * @param {string} text its content
 * @param {{ oldTree: Set<string>, newTree: Set<string> }} trees
 * @returns {{ text: string, changes: { from: string, to: string }[] }}
 */
export function rewriteText(file, text, trees) {
  const oldDir = dirname(toOld(file)).replace(/^\.$/, "");
  const newDir = dirname(file).replace(/^\.$/, "");
  /** @type {{ start: number, end: number, to: string }[]} */
  const edits = [];
  const taken = (start, end) => edits.some((e) => start < e.end && end > e.start);
  const add = (start, end, to) => {
    if (taken(start, end)) return;
    edits.push({ start, end, to });
  };

  // 1. Links to main on GitHub.
  for (const m of text.matchAll(
    /https:\/\/(?:github\.com\/tutors-sdk\/tutors-mono-repo\/(?:blob|tree|edit|raw)\/main|raw\.githubusercontent\.com\/tutors-sdk\/tutors-mono-repo\/(?:refs\/heads\/)?main)\/([^\s"'`<>()[\]]+)/g
  )) {
    const token = m[1];
    const start = m.index + m[0].length - token.length;
    const old = longestExisting(token, "", trees.oldTree);
    if (!old) continue;
    const head = token.slice(0, old.length);
    if (trees.newTree.has(head) && toNew(old.path) === old.path) continue;
    const target = toNew(old.path);
    if (target !== head) add(start, start + head.length, target);
    else add(start, start + head.length, head);
  }

  // 2. Markdown link targets without ./ are relative to the file too.
  if (/\.md$/i.test(file)) {
    for (const m of text.matchAll(/\]\(\s*<?([^)\s>#]+)/g)) {
      const token = m[1];
      if (/^(\.{1,2}\/|\/|#|[a-z][\w+.-]*:)/i.test(token)) continue;
      const start = m.index + m[0].length - token.length;
      const result = rewriteRelative(`./${token}`, oldDir, newDir, trees, { rootFallback: false });
      if (!result) continue;
      const replacement = result.replacement.replace(/^\.\//, "");
      add(start, start + result.text.length - 2, replacement);
    }
  }

  // 3. Relative paths.
  // A token stops at "](", where a markdown link's text ends and its target begins.
  for (const m of text.matchAll(/(?<![\w@$.~/-])\.{1,2}\/(?:(?!\]\()[^\s"'`<>{}|\\,;])*/g)) {
    // Scripts, workflows and package.json run from the root, so ./x there may be root-relative: tried second.
    const result = rewriteRelative(m[0], oldDir, newDir, trees, { rootFallback: true });
    if (!result) continue;
    add(m.index, m.index + result.text.length, result.replacement);
  }

  // 3b. A parent folder named from the file's own folder (resolve(__dirname, "../.."), new URL("..", import.meta.url))
  // in a file that moved deeper: the repository root, say, is now more levels up. Only a folder inside the repository
  // is followed, so after one run the path points above the old folder and a second run leaves it alone.
  const oldDepth = oldDir === "" ? 0 : oldDir.split("/").length;
  const newDepth = newDir === "" ? 0 : newDir.split("/").length;
  if (newDepth > oldDepth) {
    for (const m of text.matchAll(/(["'`])((?:\.\.\/)*\.\.\/?)\1/g)) {
      const before = text.slice(Math.max(0, m.index - 120), m.index);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const fromFile =
        /(__dirname|__file__\)|import\.meta\.(?:url|dirname)|fileURLToPath\([^()]*(?:\([^()]*\)[^()]*)?\))\)*\s*,\s*$/.test(before) || /^\s*,\s*import\.meta\.url/.test(after);
      if (!fromFile) continue;
      const dots = m[2];
      const up = dots.split("/").filter((segment) => segment === "..").length;
      if (up > oldDepth) continue;
      const target = toNew(
        oldDir
          .split("/")
          .slice(0, oldDepth - up)
          .join("/")
      );
      const rel = relative(newDir, target);
      if (rel.split("/").some((segment) => segment !== "..")) continue; // no longer an ancestor: a person decides
      const start = m.index + 1;
      add(start, start + dots.length, rel + (dots.endsWith("/") ? "/" : ""));
    }
  }

  // 3c. A moved top-level folder as one segment of a path built from the root: join(REPO_ROOT, "apps", app).
  for (const m of text.matchAll(/(\b(?:join|resolve)\(\s*[\w$.]*(?:root|repo)[\w$]*\s*,\s*)(["'`])([a-z]+)\2(?=\s*[,)])/gi)) {
    const name = m[3];
    if (!TOP_LEVEL.has(name) || /\./.test(name)) continue;
    const start = m.index + m[1].length + 1;
    add(start, start + name.length, toNew(name));
  }

  // 4. Package subpaths that moved.
  for (const [pattern, to] of SPECIFIERS) {
    for (const m of text.matchAll(pattern))
      add(
        m.index,
        m.index + m[0].length,
        to.replace(/\$(\d)/g, (_, i) => m[Number(i)])
      );
  }

  // 5. Paths from the root.
  for (const m of text.matchAll(ROOT_PATTERN)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (!rootBoundary(before)) continue;
    const [whole, prefix, tail] = m;
    // /scripts/${name} in a container is not this repository: after a bare /, only a path that exists here.
    if (before.endsWith("/") && rootSlash(before) && !afterRootVariable(before)) {
      const named = longestExisting(whole, "", trees.oldTree);
      // A whole top-level folder must be followed by something in it; a longer old path must exist as written.
      if (!named || named.length < (TOP_LEVEL.has(prefix) ? prefix.length + 2 : prefix.length)) continue;
    }
    if (TOP_LEVEL.has(prefix) || prefix === "apps") {
      // A whole folder moved: only rewrite a path that named something in it (or a pattern over it).
      const next = beforeOnLastLine(tail.split("/")[1] ?? "", /[\]()]/);
      const named = next === "" || /^[*{$<[(]/.test(next) || (longestExisting(`${prefix}/${next}`, "", trees.oldTree)?.length ?? 0) > prefix.length + 1;
      if (!named) continue;
    }
    const target = toNew(prefix);
    // A longer old path (an inner move) inside the tail decides where it went.
    const old = longestExisting(whole, "", trees.oldTree);
    if (old && old.path.length > prefix.length && toNew(old.path) !== target + old.path.slice(prefix.length)) {
      add(m.index, m.index + old.length, toNew(old.path));
      continue;
    }
    add(m.index, m.index + prefix.length, target);
  }

  edits.sort((a, b) => a.start - b.start);
  const changes = [];
  let out = "";
  let at = 0;
  for (const edit of edits) {
    const from = text.slice(edit.start, edit.end);
    if (from === edit.to) continue;
    out += text.slice(at, edit.start) + edit.to;
    at = edit.end;
    changes.push({ from, to: edit.to });
  }
  return { text: out + text.slice(at), changes };
}

/**
 * The importers of pnpm-lock.yaml: keys and link: paths follow the packages they name, and the importers are sorted
 * as pnpm writes them, so `pnpm install` leaves the file as it is.
 */
export function rewriteLockfile(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf("importers:");
  if (start < 0) return text;
  let end = start + 1;
  while (end < lines.length && (lines[end] === "" || lines[end].startsWith(" "))) end++;
  // Blank lines separate importers; keep one between each.
  const blocks = [];
  let current;
  for (const line of lines.slice(start + 1, end)) {
    const key = /^ {2}([^ ].*):( \{\})?$/.exec(line);
    if (key) {
      current = { key: key[1], lines: [] };
      blocks.push(current);
    }
    if (current && line !== "") current.lines.push(line);
  }
  for (const block of blocks) {
    // A key still in the old layout: its links are relative to the old folder.
    const fromKey = block.key === "." ? "" : block.key;
    const newKey = block.key === "." ? "." : toNew(block.key);
    const toKey = newKey === "." ? "" : newKey;
    block.lines = block.lines.map((line, i) => {
      if (i === 0) return line.replace(`  ${block.key}:`, `  ${newKey}:`);
      return line.replace(/link:(\S+)/, (whole, rel) => {
        const target = normalize(join(fromKey, rel));
        if (target.startsWith("..")) return whole;
        return `link:${relative(toKey, toNew(target)) || "."}`;
      });
    });
    block.key = newKey;
  }
  blocks.sort((a, b) => (a.key === "." ? -1 : b.key === "." ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const body = blocks.flatMap((block) => ["", ...block.lines]);
  // pnpm ends the section with a blank line before the next key.
  return [...lines.slice(0, start + 1), ...body, "", ...lines.slice(end)].join(eol);
}
