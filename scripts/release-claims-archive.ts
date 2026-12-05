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
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";

export const CLAIMS_FILE = "release/claims.yaml";
export const archiveFile = (version: string) => `release/claims/${version}.yaml`;

export type ClaimsArchive = { kind: "archived"; archive: string; reset: string } | { kind: "skipped"; reason: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (at: Date) => `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;

/** What to write when production is pinned to `version`; pure, so the steps can drive it. */
export function archiveClaims(text: string, version: string, at: Date, archiveExists = false): ClaimsArchive {
  if (archiveExists) return { kind: "skipped", reason: `${archiveFile(version)} already exists` };
  const claims = (yaml.load(text) as { claims?: unknown } | null)?.claims;
  if (!Array.isArray(claims) || claims.length === 0) return { kind: "skipped", reason: `${CLAIMS_FILE} holds no claims` };
  const start = text.search(/^claims:/m);
  const header = text.slice(0, start);
  const archive =
    `# Archived on ${day(at)}: the claims ${version} shipped with, as ${CLAIMS_FILE} held them\n` +
    `# when production moved to ${version}. Kept for the record; no workflow or harness reads this file.\n` +
    text;
  return { kind: "archived", archive, reset: `${header}claims: []\n` };
}

/** Apply archiveClaims to the files under `root`; returns a line for the log. */
export function archiveClaimsIn(root: string, version: string, at = new Date()): string {
  const target = join(root, archiveFile(version));
  const result = archiveClaims(readFileSync(join(root, CLAIMS_FILE), "utf8"), version, at, existsSync(target));
  if (result.kind === "skipped") return `claims: nothing archived (${result.reason})`;
  writeFileSync(target, result.archive);
  writeFileSync(join(root, CLAIMS_FILE), result.reset);
  return `claims: moved to ${archiveFile(version)}; ${CLAIMS_FILE} reset to claims: []`;
}
