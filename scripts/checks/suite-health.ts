import type { CallExpression } from "oxc-parser";
import { join } from "node:path";
import { REPO_ROOT, readText, toPosix, walk } from "./lib/repo.ts";
import { identifierName, lineOf, parseModule, plainStringValue, stringValue, textOf, walk as walkSyntax, type Node } from "./lib/syntax.ts";

/**
 * Suite-health lints (runway tier O): the checks that stop a test suite from
 * quietly becoming decorative.
 */

export type SuiteFindingKind = "only" | "skip" | "quarantine-expired" | "quarantine-malformed" | "no-assertion";

export interface SuiteFinding {
  kind: SuiteFindingKind;
  file: string;
  title: string;
  line: number;
}

/** Stable baseline line: no line number, so unrelated edits do not churn the baseline. */
export function formatSuiteFinding(finding: SuiteFinding): string {
  return `${finding.kind}: ${finding.file} :: ${finding.title}`;
}

const TEST_FILE = /\.(test|spec|steps)\.(ts|js|mjs)$/;

/** Directories that hold runnable tests. Fixture folders are excluded: they contain deliberate violations. */
export function findTestFiles(root: string = REPO_ROOT): string[] {
  const roots = ["tests", "apps", "packages"].map((dir) => join(root, dir));
  return roots
    .flatMap((dir) => walk(dir, (name) => TEST_FILE.test(name)))
    .filter((path) => !toPosix(path, root).includes("/fixtures/"))
    .sort();
}

const TEST_FNS = new Set(["it", "test"]);
const BLOCK_FNS = new Set(["describe", "suite"]);
const SKIP_MODIFIERS = new Set(["skip", "todo", "skipIf", "fixme"]);
/** Modifiers that still describe a single test or block; anything else (`beforeEach`, `step`, `use`) is not one. */
const TEST_MODIFIERS = new Set(["only", "each", "for", "concurrent", "sequential", "fails", "runIf", "slow", ...SKIP_MODIFIERS]);
const ASSERTION = /\b(expect|assert)\w*\s*[.(<]|\.toThrow|\bexpectTypeOf\b|\b(verify|check|should)[A-Z]\w*\s*\(|\bexpect\b/;

/**
 * A skipped test is allowed without a baseline entry when the line above it
 * carries a dated quarantine with an issue number:
 *
 *   // quarantine: #123 until 2026-10-01
 */
const QUARANTINE = /\/\/\s*quarantine\b(.*)$/i;
const QUARANTINE_VALID = /#\d+\s+until\s+(\d{4}-\d{2}-\d{2})\b/;

interface CalleeShape {
  base: string;
  modifiers: string[];
}

/** `it.skip.each(...)` -> { base: "it", modifiers: ["skip", "each"] }; handles `it.each(table)(...)`. */
function calleeShape(expression: Node): CalleeShape | undefined {
  if (expression.type === "Identifier") return { base: expression.name, modifiers: [] };
  if (expression.type === "MemberExpression" && !expression.computed) {
    const inner = calleeShape(expression.object as Node);
    return inner ? { base: inner.base, modifiers: [...inner.modifiers, (expression.property as { name: string }).name] } : undefined;
  }
  if (expression.type === "CallExpression") return calleeShape(expression.callee as Node);
  return undefined;
}

function titleOf(call: CallExpression, text: string): string {
  const first = call.arguments[0] as Node | undefined;
  if (!first) return "(untitled)";
  const literal = plainStringValue(first) ?? (first.type === "TemplateLiteral" && first.expressions.length === 0 ? stringValue(first) : undefined);
  return literal ?? textOf(text, first);
}

function lastFunctionArgument(call: CallExpression): Node | undefined {
  for (let i = call.arguments.length - 1; i >= 0; i--) {
    const arg = call.arguments[i] as Node;
    if (arg.type === "ArrowFunctionExpression" || arg.type === "FunctionExpression") return arg.body as Node | undefined;
  }
  return undefined;
}

export function lintTestSource(file: string, text: string, today: Date = new Date()): SuiteFinding[] {
  const lines = text.split(/\r?\n/);
  const findings: SuiteFinding[] = [];

  walkSyntax(parseModule(file, text), (node, parent) => {
    if (node.type !== "CallExpression") return;
    const shape = calleeShape(node.callee as Node);
    // For `it.each(table)("title", fn)` only the outer call has the title and body.
    const isInnerOfCurried = parent?.type === "CallExpression" && parent.callee === node;
    const isBlock = shape && (BLOCK_FNS.has(shape.base) || (TEST_FNS.has(shape.base) && shape.modifiers[0] === "describe"));
    const isTest = shape && TEST_FNS.has(shape.base) && shape.modifiers.every((m) => TEST_MODIFIERS.has(m));
    if (!shape || !(isBlock || isTest) || isInnerOfCurried) return;
    const line = lineOf(text, node.start);
    const title = titleOf(node, text);
    const mods = new Set(shape.modifiers);

    if (mods.has("only")) findings.push({ kind: "only", file, title, line });

    if ([...mods].some((m) => SKIP_MODIFIERS.has(m))) {
      const quarantine = lines[line - 2]?.match(QUARANTINE);
      if (!quarantine) {
        findings.push({ kind: "skip", file, title, line });
      } else {
        const valid = quarantine[1].match(QUARANTINE_VALID);
        if (!valid) findings.push({ kind: "quarantine-malformed", file, title, line });
        else if (new Date(`${valid[1]}T23:59:59Z`) < today) {
          findings.push({ kind: "quarantine-expired", file, title, line });
        }
      }
    } else if (isTest) {
      const body = lastFunctionArgument(node);
      if (body && !ASSERTION.test(textOf(text, body))) {
        findings.push({ kind: "no-assertion", file, title, line });
      }
    }
  });
  return findings;
}

export function lintTestSuite(root: string = REPO_ROOT, today: Date = new Date()): SuiteFinding[] {
  return findTestFiles(root).flatMap((path) => lintTestSource(toPosix(path, root), readText(path), today));
}

/* ---------------- feature files ---------------- */

function escapeRegExp(text: string): string {
  return text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

const CUCUMBER_CONFIGS = ["cucumber.js", "cucumber.mjs", "cucumber.cjs", "cucumber.json", "cucumber.yaml", "cucumber.yml"];

/** Minimal glob: `**` spans directories, `*` stays within one. Enough for cucumber `paths`. */
export function globToRegExp(glob: string): RegExp {
  const pattern = glob
    .replace(/^\.\//, "")
    .split("**/")
    .map((part) =>
      part
        .split("**")
        .map((piece) => piece.split("*").map(escapeRegExp).join("[^/]*"))
        .join(".*")
    )
    .join("(?:.*/)?");
  return new RegExp(`^${pattern}$`);
}

/** Feature globs a cucumber runner loads, read from any cucumber config at the repo root. */
export function executableFeatureGlobs(root: string = REPO_ROOT): string[] {
  const globs: string[] = [];
  for (const name of CUCUMBER_CONFIGS) {
    let text: string;
    try {
      text = readText(join(root, name));
    } catch {
      continue;
    }
    for (const match of text.matchAll(/["']([^"']*\.feature)["']/g)) globs.push(match[1]);
  }
  return globs;
}

/**
 * Features a steps file binds inside Vitest with vitest-cucumber, which fails the
 * run when the feature and its steps drift apart. The path must be a literal
 * relative to the repo root, so this check can read it without running anything.
 */
export function boundFeaturePaths(root: string = REPO_ROOT): Set<string> {
  const bound = new Set<string>();
  for (const path of findTestFiles(root)) {
    for (const match of readText(path).matchAll(/\bloadFeature\(\s*["'`]([^"'`$]+\.feature)["'`]/g)) {
      bound.add(match[1].replace(/^\.\//, ""));
    }
  }
  return bound;
}

/** EARS keywords are not Gherkin: a parser drops the line, and the scenario passes without its precondition. */
const DROPPED_STEP = /^\s*(While|Where|If)\s+\S/;
/** vitest-cucumber leaves a scenario tagged `@ignore` unbound without failing. */
const IGNORE_TAG = /^\s*(@\S+\s+)*@ignore\b/;

export type FeatureFindingKind = "documentation-only" | "no-scenarios" | "dropped-step" | "ignored-scenario";

export interface FeatureFinding {
  kind: FeatureFindingKind;
  file: string;
  /** The offending line, for findings about one line rather than the whole file. */
  detail?: string;
}

export function formatFeatureFinding(finding: FeatureFinding): string {
  return finding.detail ? `${finding.kind}: ${finding.file} :: ${finding.detail}` : `${finding.kind}: ${finding.file}`;
}

export function lintFeatureFiles(root: string = REPO_ROOT): FeatureFinding[] {
  const globs = executableFeatureGlobs(root).map(globToRegExp);
  const bound = boundFeaturePaths(root);
  return walk(root, (name) => name.endsWith(".feature"))
    .map((path) => ({ path, file: toPosix(path, root) }))
    .filter(({ file }) => !file.includes("/fixtures/"))
    .flatMap(({ path, file }): FeatureFinding[] => {
      const text = readText(path);
      if (!/^\s*Scenario( Outline)?:/m.test(text)) return [{ kind: "no-scenarios", file }];
      // A feature tagged @ui or @journey is proved by Playwright tests; the EARS audit checks each scenario has one.
      const provedInBrowser = /^\s*(@\S+\s+)*@(ui|journey)\b[^\n]*\n\s*Feature:/m.test(text);
      if (!bound.has(file) && !provedInBrowser && !globs.some((glob) => glob.test(file))) return [{ kind: "documentation-only", file }];
      return text.split(/\r?\n/).flatMap((line): FeatureFinding[] => {
        if (DROPPED_STEP.test(line)) return [{ kind: "dropped-step", file, detail: line.trim() }];
        if (IGNORE_TAG.test(line)) return [{ kind: "ignored-scenario", file, detail: line.trim() }];
        return [];
      });
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

/* ---------------- uncollected test files ---------------- */

/** What one runner config collects, as repo-relative path patterns. */
export interface TestRunner {
  config: string;
  include: RegExp[];
  exclude: RegExp[];
}

const RUNNER_CONFIG = /^(vitest|playwright)[\w.-]*\.config(\.[\w-]+)?\.[cm]?[jt]s$/;
/** Vitest's and Playwright's default: any `.test` or `.spec` file under the config's directory. */
const DEFAULT_MATCH = /(?:.*\/)?[^/]*\.(test|spec)\.[cm]?[jt]sx?$/;

function stringsOf(node: Node): string[] | undefined {
  const one = stringValue(node);
  if (one !== undefined) return [one];
  if (node.type === "ArrayExpression") {
    const all = node.elements.map((e) => (e ? stringValue(e as Node) : undefined));
    if (all.every((v): v is string => v !== undefined)) return all;
  }
  return undefined;
}

/**
 * Reads include/exclude (Vitest, inside `test: {}`) or testDir/testMatch/testIgnore
 * (Playwright, top level) from a config's literal values. A value the check
 * cannot read statically is an error, so a config cannot silently opt out.
 */
export function readRunner(config: string, text: string): TestRunner {
  const values = new Map<string, string[]>();
  const vitest = /(^|\/)vitest/.test(config);
  const wanted = (node: Node, key: string) => {
    const owner = (node as { parent?: Node }).parent && ((node as { parent?: Node }).parent as { parent?: Node }).parent;
    if (vitest) {
      return (
        owner?.type === "Property" &&
        !owner.shorthand &&
        !owner.method &&
        !owner.computed &&
        identifierName(owner.key as Node) === "test" &&
        (key === "include" || key === "exclude")
      );
    }
    return (owner?.type === "CallExpression" || owner?.type === "ExportDefaultDeclaration") && ["testDir", "testMatch", "testIgnore"].includes(key);
  };
  walkSyntax(parseModule(config, text), (node) => {
    if (node.type !== "Property" || node.computed || node.method || node.kind !== "init") return;
    const key = identifierName(node.key as Node);
    if (key === undefined || !wanted(node, key)) return;
    const strings = node.shorthand ? undefined : stringsOf(node.value as Node);
    if (!strings) throw new Error(`${config}: ${key} is not a string literal or an array of them`);
    values.set(key, strings);
  });

  const configDir = config.includes("/") ? config.slice(0, config.lastIndexOf("/") + 1) : "";
  const testDir = vitest ? "" : (values.get("testDir")?.[0] ?? ".").replace(/^\.\/?/, "").replace(/\/$/, "");
  const base = testDir ? `${configDir}${testDir}/` : configDir;
  // A pattern without a slash matches a file name at any depth, as both runners do.
  const pattern = (glob: string) => {
    const clean = glob.replace(/^\.\//, "");
    return new RegExp(`^${escapeRegExp(base)}${globToRegExp(clean.includes("/") ? clean : `**/${clean}`).source.slice(1)}`);
  };
  const defaultMatch = new RegExp(`^${escapeRegExp(base)}${DEFAULT_MATCH.source}`);
  const include = values.get(vitest ? "include" : "testMatch")?.map(pattern) ?? [defaultMatch];
  return { config, include, exclude: (values.get(vitest ? "exclude" : "testIgnore") ?? []).map(pattern) };
}

export function discoverRunners(root: string = REPO_ROOT): TestRunner[] {
  return walk(root, (name) => RUNNER_CONFIG.test(name))
    .map((path) => toPosix(path, root))
    .filter((file) => !file.includes("/fixtures/"))
    .sort()
    .map((file) => readRunner(file, readText(join(root, file))));
}

/** `deno test [flags] [paths]`, optionally after `cd <dir> &&` on the same line. */
/** What `deno test <dir>` collects: `test.ts`, `*.test.ts` and `*_test.ts`, in any JS or TS flavour. */
const DENO_MATCH = /(?:.*\/)?(?:[^/]*[._])?test\.[cm]?[jt]sx?$/;
const DENO_TEST = /(?:\bcd\s+(\S+)\s*&&\s*)?\bdeno\s+test\b([^\n|;&]*)/;

/**
 * Deno has no runner config: a Deno test runs only if a workflow step calls
 * `deno test` on its directory, so those steps are the runners.
 */
export function discoverDenoRunners(root: string = REPO_ROOT): TestRunner[] {
  const runners: TestRunner[] = [];
  for (const path of walk(join(root, ".github", "workflows"), (name) => /\.ya?ml$/.test(name)).sort()) {
    const config = toPosix(path, root);
    for (const line of readText(path).split(/\r?\n/)) {
      const match = line.trim().startsWith("#") ? null : line.match(DENO_TEST);
      if (!match) continue;
      const cwd = (match[1] ?? "").replace(/^\.\/?/, "").replace(/\/$/, "");
      const targets = match[2].split(/\s+/).filter((arg) => arg && !arg.startsWith("-"));
      const include = (targets.length ? targets : ["."]).map((target) => {
        const full = [cwd, target.replace(/^\.\/?/, "").replace(/\/$/, "")].filter(Boolean).join("/");
        if (TEST_FILE.test(full)) return new RegExp(`^${escapeRegExp(full)}$`);
        return new RegExp(`^${escapeRegExp(full ? `${full}/` : "")}${DENO_MATCH.source}`);
      });
      runners.push({ config, include, exclude: [] });
    }
  }
  return runners;
}

/** Test files no runner config or `deno test` step collects: they look like coverage and run nowhere. */
export function lintUncollectedTests(root: string = REPO_ROOT): string[] {
  const runners = [...discoverRunners(root), ...discoverDenoRunners(root)];
  return findTestFiles(root)
    .map((path) => toPosix(path, root))
    .filter((file) => !runners.some((r) => r.include.some((p) => p.test(file)) && !r.exclude.some((p) => p.test(file))))
    .map((file) => `uncollected: ${file}`);
}
