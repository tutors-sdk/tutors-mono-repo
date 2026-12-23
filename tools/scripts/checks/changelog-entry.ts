/**
 * The CHANGELOG entry check (Rule 0923; CONTRIBUTING.md#changelog-entries, docs/RELEASES.md).
 *
 * release-please keeps the version and the release notes, but CHANGELOG.md stays curated by hand: each pull request
 * to main writes its own line under its section's `### Unreleased` heading, and release-please.yml stamps the version
 * heading over those lines on the release pull request. A pull request that writes none leaves its change out of the
 * CHANGELOG, out of the claims (`reason: "CHANGELOG 18.1.0: ..."`) and out of the harness's `changes`, so this fails it
 * before the merge.
 *
 * A line counts when the diff adds it (or rewrites it) and the nearest `##` or `###` heading above it in the head's
 * CHANGELOG.md is `### Unreleased`: `####` sub-headings such as `#### Fixes` sit inside it. Headings and blank lines
 * do not count. A line whose hint is `(none)` counts: it says nothing observable should differ, which is an entry.
 *
 * The release pull request, Dependabot's and the deploy pin pull request are exempt by their head branch in
 * changelog-entry.yml, not here.
 *
 *   pnpm check:changelog-entry --base origin/main --head HEAD
 *
 * Imports Node built-ins only, so the workflow runs it with Node and no install.
 */
import { execFileSync, type ExecFileSyncOptionsWithStringEncoding } from "node:child_process";
import { pathToFileURL } from "node:url";

const CHANGELOG = "CHANGELOG.md";

export interface Entry {
  /** 1-based line number in the head's CHANGELOG.md. */
  line: number;
  /** The `## ` section the line is in, `Reader (\`tutors-reader\`)`, or "" before any. */
  section: string;
  text: string;
}

const HEADING = /^(#{1,6})\s+(\S.*)$/;
const UNRELEASED = /^unreleased$/i;

/** The new-file line numbers a unified diff (any context, one file) adds. */
function addedLineNumbers(diff: string): number[] {
  const added: number[] = [];
  let next = 0;
  let inHunk = false;
  for (const line of diff.split(/\r?\n/)) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      next = Number(hunk[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    if (line.startsWith("+")) {
      added.push(next);
      next += 1;
    } else if (line.startsWith(" ")) {
      next += 1;
    } else if (line.startsWith("diff --git")) {
      inHunk = false;
    }
    // "-" lines and "\ No newline at end of file" do not move the new file's line number.
  }
  return added;
}

/** The lines of `changelog` under a `### Unreleased` heading, with their `## ` section. */
function unreleasedLines(changelog: string): Map<number, Omit<Entry, "line">> {
  const out = new Map<number, Omit<Entry, "line">>();
  let section = "";
  let unreleased = false;
  changelog.split(/\r?\n/).forEach((text, i) => {
    const heading = HEADING.exec(text);
    if (heading && heading[1]!.length <= 3) {
      if (heading[1]!.length <= 2) section = heading[2]!.trim();
      unreleased = heading[1]!.length === 3 && UNRELEASED.test(heading[2]!.trim());
      return;
    }
    if (unreleased) out.set(i + 1, { section, text });
  });
  return out;
}

/** The entries a pull request adds under `### Unreleased`: added lines that are neither blank nor a heading. */
export function addedEntries(changelog: string, diff: string): Entry[] {
  const under = unreleasedLines(changelog);
  return addedLineNumbers(diff)
    .map((line) => ({ line, ...under.get(line) }))
    .filter((entry): entry is Entry => entry.text !== undefined && entry.text.trim() !== "" && !HEADING.test(entry.text));
}

/** One line of output; the scripts here write through process.stdout, not console. */
const say = (line: string) => process.stdout.write(`${line}\n`);

const GIT_OPTIONS: ExecFileSyncOptionsWithStringEncoding = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
// git from the PATH is the point: the check runs on the CI runner's own git, or a developer's.
const git = (...args: string[]) => execFileSync("git", args, GIT_OPTIONS); // NOSONAR typescript:S4036

function main(argv: string[]): number {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const base = arg("--base") ?? "origin/main";
  const head = arg("--head") ?? "HEAD";
  const mergeBase = git("merge-base", base, head).trim();
  const diff = git("diff", "--unified=0", "--no-color", "--no-ext-diff", mergeBase, head, "--", CHANGELOG);
  let changelog: string;
  try {
    changelog = git("show", `${head}:${CHANGELOG}`);
  } catch {
    changelog = "";
  }
  const entries = addedEntries(changelog, diff);
  if (entries.length === 0) {
    say(
      `::error file=${CHANGELOG},title=CHANGELOG entry::This pull request adds no line under a "### Unreleased" heading of ${CHANGELOG}. Add one under your section's "### Unreleased", ending with the artefacts it moves or (none), and the PR number: "- Nav bar: link contrast raised to 4.5:1 (axe, dom) (PR #301)". See CONTRIBUTING.md#changelog-entries.`
    );
    return 1;
  }
  for (const entry of entries) say(`${CHANGELOG}:${entry.line} (${entry.section || "no section"}): ${entry.text.trim().slice(0, 160)}`);
  say(`${entries.length} line${entries.length === 1 ? "" : "s"} under "### Unreleased".`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
