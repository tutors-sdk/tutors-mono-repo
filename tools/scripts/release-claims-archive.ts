/**
 * Archive release/claims.yaml when production moves to a release (Rules 0799, 0800).
 *
 * release/claims.yaml says what a release meant to change, judged against the release
 * before it. Once that release is production its claims describe production, so the next
 * Main to RC forecast reports every one as matching nothing. pnpm deploy:pin calls this
 * after it pins the overlays: the list moves to release/claims/<version>.yaml under a
 * dated header, and release/claims.yaml keeps its header with `claims: []`. Merging the
 * pin pull request is the deploy, so the claims move exactly when production does.
 * release/claims/ is a record only: no workflow or harness reads it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";

export const CLAIMS_FILE = "release/claims.yaml";
export const archiveFile = (version: string) => `release/claims/${version}.yaml`;

export type ClaimsArchive = { kind: "archived"; archive: string; reset: string } | { kind: "skipped"; reason: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (at: Date) => `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;

const claimsOf = (text: string): unknown[] => {
  const claims = (yaml.load(text) as { claims?: unknown } | null)?.claims;
  return Array.isArray(claims) ? claims : [];
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What to write when production is pinned to `version`; pure, so the steps can drive it.
 *
 * `released` is release/claims.yaml as the vX.Y.Z tag holds it, `current` as main holds it. Only the
 * released claims are archived. A claim main added after the tag did not ship in `version`, so it stays
 * in release/claims.yaml for the next release (written back without its comments, which belonged to
 * the file as a whole); when nothing was added the file keeps its header and `claims: []`.
 */
export function archiveClaims(current: string, version: string, at: Date, archiveExists = false, released: string = current): ClaimsArchive {
  if (archiveExists) return { kind: "skipped", reason: `${archiveFile(version)} already exists` };
  const shipped = claimsOf(released);
  if (shipped.length === 0) return { kind: "skipped", reason: `${CLAIMS_FILE} holds no claims` };
  const header = current.slice(0, Math.max(0, current.search(/^claims:/m)));
  const archive =
    `# Archived on ${day(at)}: the claims ${version} shipped with, as ${CLAIMS_FILE} held them\n` +
    `# when production moved to ${version}. Kept for the record; no workflow or harness reads this file.\n` +
    released;
  const later = claimsOf(current).filter((claim) => !shipped.some((s) => same(s, claim)));
  const list = later.length === 0 ? "claims: []\n" : yaml.dump({ claims: later }, { lineWidth: -1 });
  return { kind: "archived", archive, reset: `${header}${list}` };
}

/** The release's own claims file, from its tag; undefined when the tag does not carry one. */
function releasedClaims(root: string, version: string): string | undefined {
  try {
    return execFileSync("git", ["show", `v${version}:${CLAIMS_FILE}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own git
  } catch {
    return undefined;
  }
}

/** Apply archiveClaims to the files under `root`; returns a line for the log. */
export function archiveClaimsIn(root: string, version: string, at = new Date()): string {
  const target = join(root, archiveFile(version));
  const current = readFileSync(join(root, CLAIMS_FILE), "utf8");
  const result = archiveClaims(current, version, at, existsSync(target), releasedClaims(root, version) ?? current);
  if (result.kind === "skipped") return `claims: nothing archived (${result.reason})`;
  writeFileSync(target, result.archive);
  writeFileSync(join(root, CLAIMS_FILE), result.reset);
  return `claims: moved ${version}'s claims to ${archiveFile(version)}; ${CLAIMS_FILE} keeps ${claimsOf(result.reset).length} added since`;
}
