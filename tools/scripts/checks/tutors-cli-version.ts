/**
 * The tutors program's version covers its changes (Rules 0932-0935; docs/RELEASES.md#the-tutors-program).
 *
 * The `tutors` npm package keeps its own version line (5.x: courses run `npx tutors@5`), and npm-publish.yml skips a
 * version npm already has. So a change to what the package ships, with no version bump, would never reach npm. This
 * check decides whether a pull request changes the shipped program and, when it does, that its version will publish.
 *
 * What counts as shipped is esbuild's own input graph for the npm bundle (bundleInputs in
 * src/apps/cli/npm/tutors/build.mjs): every file the bundle compiles in, from src/apps/cli and the Tutors libraries
 * it imports under src/course and elsewhere, intersected with the diff. Plus the npm package's package.json when a
 * field other than its version changes (its dependencies are what npm installs beside the bundle). Computing the
 * graph takes well under a second once the workspace is installed; building and packing twice (base and head) and
 * comparing the tarballs would need two installs and is not reproducible byte for byte across esbuild versions.
 *
 * When the program changed, it passes when:
 *   - the package's version is greater than every version npm has (a new bump, or one an earlier pull request
 *     planned and npm does not have yet: several pull requests can share it), or
 *   - the pull request carries the label `tutors-cli: no publish` (EXCEPTION_LABEL): a person with triage or write
 *     access recorded that this change is not to be published yet.
 * It fails when npm already has the version, or the version is lower than npm's latest. When npm cannot be read it
 * says so, as a result of its own (exit 2), never as a pass or a "changed".
 *
 *   node tools/scripts/checks/tutors-cli-version.ts --mode pr --base <sha> [--head <sha>]
 *   node tools/scripts/checks/tutors-cli-version.ts --mode release --base v18.0.0 [--head <sha>]
 *
 * `pr` diffs from the merge base of base and head (what the pull request changes); `release` diffs from the last
 * release's tag to the release pull request's head (everything the next release ships). Labels come from the
 * LABELS environment variable, a JSON array of names. Exit 0 pass, 1 needs a bump, 2 npm could not be read, 3 the check
 * itself broke.
 */
import { execFileSync, type ExecFileSyncOptionsWithStringEncoding } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const EXCEPTION_LABEL = "tutors-cli: no publish";
export const PACKAGE_JSON = "src/apps/cli/npm/tutors/package.json";
const REGISTRY = "https://registry.npmjs.org/tutors";

export type Result = "unchanged" | "exception" | "bumped" | "pending" | "needs-bump" | "registry-error";

export interface Verdict {
  result: Result;
  /** 0 pass, 1 needs a bump, 2 npm could not be read. */
  exitCode: 0 | 1 | 2;
  message: string;
}

/** X.Y.Z as numbers; a version that is not X.Y.Z sorts below every one that is. */
function parts(version: string): number[] {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  return match ? match.slice(1).map(Number) : [-1, -1, -1];
}

/** Negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

/**
 * The paths `git diff --name-status --find-renames` reports as changed, at their new path. A file moved without a
 * change (R100) is not a change to what the bundle compiles: the bytes are the same, only the path moved.
 */
export function changedFiles(nameStatus: string): string[] {
  return nameStatus
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"))
    .filter((cols) => cols[0] !== "R100")
    .map((cols) => cols.at(-1)!);
}

/** The changed files the shipped program is made of: the bundle's inputs in the diff, and the package's manifest. */
export function touchedInputs(changed: readonly string[], inputs: readonly string[], manifestChanged: boolean): string[] {
  const set = new Set(inputs);
  const touched = changed.filter((path) => set.has(path));
  if (manifestChanged && !touched.includes(PACKAGE_JSON)) touched.push(PACKAGE_JSON);
  return touched.sort((a, b) => a.localeCompare(b));
}

/** Whether two package.json texts differ in anything but their version. */
export function manifestChangedBeyondVersion(before: string | null, after: string | null): boolean {
  if (before === null || after === null) return before !== after;
  const strip = (text: string) => {
    const manifest = JSON.parse(text) as Record<string, unknown>;
    delete manifest.version;
    return JSON.stringify(manifest);
  };
  return strip(before) !== strip(after);
}

/** The decision; pure, so the steps drive it. `published` is npm's version list, or the error reading it. */
export function decide(input: {
  touched: readonly string[];
  headVersion: string;
  baseVersion?: string;
  published: readonly string[] | { error: string };
  labels: readonly string[];
}): Verdict {
  const { touched, headVersion, baseVersion, published, labels } = input;
  const what = touched.slice(0, 5).join(", ") + (touched.length > 5 ? ` and ${touched.length - 5} more` : "");
  if (touched.length === 0) return { result: "unchanged", exitCode: 0, message: "Nothing the tutors npm package ships changed." };
  if (labels.includes(EXCEPTION_LABEL))
    return { result: "exception", exitCode: 0, message: `The tutors program changed (${what}), and the "${EXCEPTION_LABEL}" label records that it is not to be published yet.` };
  if (!Array.isArray(published)) {
    const { error } = published as { error: string };
    return {
      result: "registry-error",
      exitCode: 2,
      message: `The tutors program changed (${what}), but npm could not be read to check tutors@${headVersion}: ${error}. Re-run the check.`
    };
  }
  const latest = [...published].sort(compareVersions).at(-1);
  if (published.includes(headVersion))
    return {
      result: "needs-bump",
      exitCode: 1,
      message: `The tutors program changed (${what}), but npm already has tutors@${headVersion}, so npm-publish.yml would skip it. Bump the version in ${PACKAGE_JSON} and src/apps/cli/package.json past ${latest}, or a reviewer adds the "${EXCEPTION_LABEL}" label.`
    };
  if (latest !== undefined && compareVersions(headVersion, latest) <= 0)
    return {
      result: "needs-bump",
      exitCode: 1,
      message: `The tutors program changed (${what}), and tutors@${headVersion} is not above npm's latest, ${latest}. Bump the version in ${PACKAGE_JSON} and src/apps/cli/package.json past ${latest}, or a reviewer adds the "${EXCEPTION_LABEL}" label.`
    };
  if (baseVersion !== undefined && baseVersion === headVersion)
    return { result: "pending", exitCode: 0, message: `The tutors program changed (${what}); tutors@${headVersion} is already planned and not on npm yet, so it ships with it.` };
  return {
    result: "bumped",
    exitCode: 0,
    message: `The tutors program changed (${what}); tutors@${headVersion} is above npm's latest${latest ? `, ${latest}` : ""}, so it will be published.`
  };
}

/** npm's versions of tutors, or the reason they could not be read. */
export async function publishedVersions(fetchImpl: typeof fetch = fetch): Promise<string[] | { error: string }> {
  try {
    const res = await fetchImpl(REGISTRY, { headers: { accept: "application/vnd.npm.install-v1+json" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { error: `HTTP ${res.status} from ${REGISTRY}` };
    const versions = ((await res.json()) as { versions?: Record<string, unknown> }).versions;
    if (!versions || typeof versions !== "object") return { error: `${REGISTRY} lists no versions` };
    return Object.keys(versions);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** The pull request's labels from the LABELS environment variable, a JSON array of names; none when unreadable. */
function parseLabels(json: string | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../..");
const GIT_OPTIONS: ExecFileSyncOptionsWithStringEncoding = { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
// git from the PATH is the point: the check runs on the CI runner's own git, or a developer's.
const git = (...args: string[]) => execFileSync("git", args, GIT_OPTIONS); // NOSONAR typescript:S4036
const show = (ref: string, path: string): string | null => {
  try {
    return git("show", `${ref}:${path}`);
  } catch {
    return null;
  }
};
const say = (line: string) => process.stdout.write(`${line}\n`);

async function main(argv: string[]): Promise<number> {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const mode = arg("--mode") ?? "pr";
  const head = arg("--head") ?? "HEAD";
  const base = arg("--base") ?? "origin/main";
  const from = mode === "release" ? base : git("merge-base", base, head).trim();
  const changed = changedFiles(git("diff", "--name-status", "--find-renames", from, head));
  const build = (await import(pathToFileURL(resolve(ROOT, "src/apps/cli/npm/tutors/build.mjs")).href)) as { bundleInputs: (root?: string) => Promise<string[]> };
  const inputs = await build.bundleInputs(ROOT);
  const before = show(from, PACKAGE_JSON);
  const after = show(head, PACKAGE_JSON);
  const touched = touchedInputs(changed, inputs, manifestChangedBeyondVersion(before, after));
  const versionOf = (text: string | null) => (text === null ? undefined : (JSON.parse(text) as { version: string }).version);
  const labels = parseLabels(process.env.LABELS);
  const verdict = decide({
    touched,
    headVersion: versionOf(after) ?? "0.0.0",
    baseVersion: mode === "pr" ? versionOf(before) : undefined,
    published: touched.length === 0 ? [] : await publishedVersions(),
    labels
  });
  say(`${inputs.length} files make up the tutors npm bundle; ${touched.length} of them changed (${mode}, from ${from.slice(0, 12)}).`);
  if (verdict.exitCode === 0) say(verdict.message);
  else say(`::error title=${verdict.result === "registry-error" ? "npm could not be read" : "tutors version"}::${verdict.message}`);
  say(`result=${verdict.result}`);
  return verdict.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 3;
    }
  );
}
