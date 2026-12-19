/**
 * Vendor ties in product code (issue #345), ratcheted. Every tie to Netlify, Supabase or
 * tutors.dev in the apps and packages is listed in a baseline that may only shrink, so a
 * migration PR shows its progress as deleted lines and a new tie fails CI with its file.
 *
 *   pnpm check:portability           # fails on new ties or stale baseline entries
 *   pnpm check:portability --print   # print every current tie, one per line
 *   pnpm check:portability --summary # counts per kind of tie
 *
 * Baseline: tests/architecture/known-portability.txt. Rules 0802 and 0803.
 *
 * An entry is `<kind>: <file> #<n>`, the nth tie of that kind in the file, so moving code
 * within a file changes nothing, a removed tie leaves the last entry stale, and an added one
 * appears as a new entry. Tests, fixtures and comment lines are not product code and are not
 * counted. The static half of P08: the release harness's network capture is the runtime half.
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describeRatchet, ratchet } from "./lib/ratchet.ts";
import { REPO_ROOT, readBaseline, readText, toPosix, walk } from "./lib/repo.ts";
import { byCodeUnit } from "../lib/order.mjs";

export const PORTABILITY_BASELINE = "tests/architecture/known-portability.txt";

/** A tie found by matching source lines. */
export interface LinePattern {
  kind: string;
  pattern: RegExp;
}

export const LINE_PATTERNS: readonly LinePattern[] = [
  { kind: "netlify.app", pattern: /netlify\.app/g },
  { kind: "tutors.dev", pattern: /tutors\.dev/g },
  { kind: "supabase-js import", pattern: /["']@supabase\/supabase-js["']/g },
  { kind: "PUBLIC_SUPABASE", pattern: /PUBLIC_SUPABASE_[A-Z_]*/g },
  { kind: "adapter-auto", pattern: /["']@sveltejs\/adapter-auto["']/g }
];

const SOURCE = /\.(ts|js|mjs|cjs|svelte|html)$/;
const NOT_PRODUCT = /(?:(?:^|\/)(?:test|tests|__tests__|fixtures|__mocks__)\/)|(?:\.(?:test|spec|stories)\.[a-z]+$)/;
const COMMENT = /^\s*(\/\/|\/\*|\*|<!--)/;

/** Ties of each line-pattern kind in one file's text, comment lines ignored. */
export function lineTies(path: string, text: string, patterns: readonly LinePattern[] = LINE_PATTERNS): string[] {
  const counts = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    if (COMMENT.test(line)) continue;
    for (const { kind, pattern } of patterns) {
      const hits = line.match(pattern)?.length ?? 0;
      if (hits > 0) counts.set(kind, (counts.get(kind) ?? 0) + hits);
    }
  }
  const out: string[] = [];
  for (const [kind, n] of counts) for (let i = 1; i <= n; i++) out.push(`${kind}: ${path} #${i}`);
  return out;
}

/** Whether a repo-relative path is product code: source under a src folder of an app or a package, at any depth. */
export function isProductSource(path: string): boolean {
  return /^src\/(.+\/)?src\//.test(path) && SOURCE.test(path) && !NOT_PRODUCT.test(path);
}

function subdirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => join(dir, d.name));
}

/** Every vendor tie in the repository's product code, sorted. */
export function portabilityTies(root: string = REPO_ROOT): string[] {
  const apps = subdirs(join(root, "src/apps"));
  // Every workspace package (npm or Deno manifest), however deep (src/platform/i18n as well as src/course/model).
  const packages = [...new Set(walk(join(root, "src"), (name) => name === "package.json" || name === "deno.json" || name === "jsr.json").map((file) => dirname(file)))];
  const files = new Set([...apps, ...packages].flatMap((dir) => walk(join(dir, "src"), (name) => SOURCE.test(name))));
  const ties: string[] = [];
  for (const file of [...files].sort(byCodeUnit)) {
    const path = toPosix(file, root);
    if (isProductSource(path)) ties.push(...lineTies(path, readText(file)));
  }
  for (const app of apps) {
    const name = toPosix(app, root);
    if (existsSync(join(app, "netlify.toml"))) ties.push(`netlify.toml: ${name}/netlify.toml #1`);
    const manifest = join(app, "package.json");
    if (existsSync(manifest)) {
      const pkg = JSON.parse(readText(manifest)) as Record<string, Record<string, string> | undefined>;
      if (pkg.dependencies?.["@sveltejs/adapter-netlify"] || pkg.devDependencies?.["@sveltejs/adapter-netlify"]) {
        ties.push(`adapter-netlify dependency: ${name}/package.json #1`);
      }
    }
  }
  return ties.sort(byCodeUnit);
}

/** Ties per kind, for the summary and the issue's table. */
export function summarise(ties: readonly string[]): Map<string, { ties: number; files: number }> {
  const byKind = new Map<string, { ties: number; files: Set<string> }>();
  for (const tie of ties) {
    const [kind, rest] = tie.split(/: (.*)/s) as [string, string];
    const file = rest.replace(/ #\d+$/, "");
    const entry = byKind.get(kind) ?? { ties: 0, files: new Set<string>() };
    entry.ties++;
    entry.files.add(file);
    byKind.set(kind, entry);
  }
  return new Map([...byKind].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, { ties: v.ties, files: v.files.size }]));
}

function main(args: string[]) {
  const current = portabilityTies();
  if (args.includes("--print")) {
    process.stdout.write(current.join("\n") + "\n");
    return;
  }
  if (args.includes("--summary")) {
    for (const [kind, { ties, files }] of summarise(current)) process.stdout.write(`${kind}: ${ties} in ${files} file(s)\n`);
    return;
  }
  const outcome = ratchet(current, readBaseline(resolve(REPO_ROOT, PORTABILITY_BASELINE)));
  if (outcome.added.length === 0 && outcome.stale.length === 0) {
    process.stdout.write(`portability: ${current.length} known vendor tie(s), no new ones.\n`);
    return;
  }
  process.stderr.write(describeRatchet("portability", PORTABILITY_BASELINE, outcome) + "\n");
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
