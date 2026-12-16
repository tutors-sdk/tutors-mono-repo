/**
 * Stamp CHANGELOG.md for a release (docs/RELEASES.md; Rule 0907).
 *
 * CHANGELOG.md keeps one section per product (Reader, Live, ..., Shared Packages), and each section
 * collects its new lines under `### Unreleased`, written on main in the pull request that makes the
 * change. A release gives those lines their version: every section whose `### Unreleased` has entries
 * gets a `### vX.Y.Z (YYYY-MM)` heading over them, under a fresh, empty `### Unreleased`. A section with
 * nothing unreleased is left alone, and so is a section that already has the version's heading, so
 * stamping twice changes nothing.
 *
 * The heading matters beyond the reader: `pnpm check:migrations` reads the `### vX.Y.Z` headings as
 * the versions that have shipped, and the release harness's `harness changes` reads each section's
 * `### v<version>` subsection at the release tag. release-please.yml runs this on the release pull
 * request after release-please has bumped the version, so the tag carries the stamped file; release
 * PR candidates are not cut until it has (`--check`, release-dispatch.yml).
 *
 *   node tools/scripts/release-changelog-stamp.ts --version 18.1.0 [--month 2026-12] [--file CHANGELOG.md] [--check]
 *
 * Without --check it rewrites the file and prints the sections it stamped. With --check it changes
 * nothing and exits 1 when stamping would change the file. It imports node built-ins only, so Node runs
 * it without an install (type stripping).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export interface Stamp {
  text: string;
  /** The product sections (their `## ` heading text) that got the version heading. */
  stamped: string[];
  /** Sections that already had it. */
  already: string[];
}

const VERSION = /^\d+\.\d+\.\d+$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month a release is stamped with, as CHANGELOG.md writes it: 2026-12. UTC. */
export function monthOf(at: Date): string {
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
}

const isUnreleased = (line: string) => /^###\s+Unreleased\s*$/i.test(line);
const endsBody = (line: string) => /^#{2,3}\s/.test(line) || /^---\s*$/.test(line);
const headingOf = (version: string) => new RegExp(`^###\\s+v${version.replaceAll(".", "\\.")}(\\s|$)`);

/** Stamp `text` for `version`; pure. */
export function stampChangelog(text: string, version: string, month: string): Stamp {
  if (!VERSION.test(version)) throw new Error(`--version must be X.Y.Z (got '${version}')`);
  if (!MONTH.test(month)) throw new Error(`--month must be YYYY-MM (got '${month}')`);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const heading = headingOf(version);
  const stamped: string[] = [];
  const already: string[] = [];

  // A product section runs from its `## ` heading to the next one.
  const sections: { title: string; start: number; end: number }[] = [];
  lines.forEach((line, i) => {
    if (/^##\s/.test(line)) {
      if (sections.length > 0) sections[sections.length - 1]!.end = i;
      sections.push({ title: line.replace(/^##\s+/, "").trim(), start: i, end: lines.length });
    }
  });

  const inserts: number[] = [];
  for (const section of sections) {
    const body = lines.slice(section.start + 1, section.end);
    if (body.some((line) => heading.test(line))) {
      already.push(section.title);
      continue;
    }
    const at = body.findIndex(isUnreleased);
    if (at < 0) continue;
    let hasEntries = false;
    for (let j = at + 1; j < body.length && !endsBody(body[j]!); j++) {
      if (body[j]!.trim() !== "") {
        hasEntries = true;
        break;
      }
    }
    if (!hasEntries) continue;
    inserts.push(section.start + 1 + at);
    stamped.push(section.title);
  }

  if (inserts.length === 0) return { text, stamped, already };
  const out: string[] = [];
  lines.forEach((line, i) => {
    out.push(line);
    if (inserts.includes(i)) out.push("", `### v${version} (${month})`);
  });
  return { text: out.join(eol), stamped, already };
}

export function parseArgs(argv: string[]): { version: string; month?: string; file: string; check: boolean } {
  let version = "";
  let month: string | undefined;
  let file = "CHANGELOG.md";
  let check = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === "--version") version = value().replace(/^v/, "");
    else if (arg === "--month") month = value();
    else if (arg === "--file") file = value();
    else if (arg === "--check") check = true;
    else if (arg !== "--") throw new Error(`unknown argument ${arg}`);
  }
  if (version === "") throw new Error("--version X.Y.Z is required");
  return { version, month, file, check };
}

/** One line of output; the scripts here write through process.stdout, not console. */
const say = (line: string) => process.stdout.write(`${line}\n`);

function main(): number {
  const args = parseArgs(process.argv.slice(2));
  const before = readFileSync(args.file, "utf8");
  const { text, stamped, already } = stampChangelog(before, args.version, args.month ?? monthOf(new Date()));
  if (args.check) {
    if (text === before) {
      say(`${args.file} needs no stamp for v${args.version}${already.length ? ` (stamped: ${already.join(", ")})` : " (nothing unreleased)"}`);
      return 0;
    }
    say(`${args.file} is not stamped for v${args.version}: ${stamped.join(", ")} have unreleased entries`);
    return 1;
  }
  if (text !== before) writeFileSync(args.file, text);
  say(stamped.length ? `Stamped v${args.version} in ${stamped.join(", ")}` : `Nothing to stamp for v${args.version}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
