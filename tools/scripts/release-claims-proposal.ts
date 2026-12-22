/**
 * The next release's claims, from the Main to RC forecast, on the release pull request (issue #679, Rules 0841-0844;
 * docs/RELEASES.md#the-claims).
 *
 * Every night the release harness judges main as if it were cut today (Main to RC) and, since harness 1.68.0,
 * keeps beside the forecast the claims it proposes: release/claims.yaml as the forecast judged it, with a claim
 * for each cause a PR explains (declared in its CHANGELOG line, or traced to its code) and the claims production
 * already ships taken out. Causes no PR explains are listed for a person and never claimed: they need a claim
 * written by hand, in a pull request to main.
 *
 * release-please.yml's `claims` job runs this after every rewrite of the release pull request and on its schedule.
 * It reads the newest forecast on the harness's `main-preview` branch and plans one of two things: apply the
 * proposed file to release/claims.yaml on the release pull request's branch (release-please--branches--main--components--tutors), or
 * skip and say why. The plan is always made against main's release/claims.yaml, never the release branch's, so
 * applying it again changes nothing. Merging the release pull request, behind its "Release gate", is the review:
 * 18.0.0 was cut with `claims: []` and its release run failed on 250 unclaimed differences the forecasts had already
 * traced to their PRs.
 *
 *   pnpm release:claims:proposal [--out dir]
 *
 * prints the plan; with --out it writes plan.json there, and claims.yaml when the plan applies, and comment.md (the
 * release pull request's one claims comment) whenever the forecast carries a proposal.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { validateClaimsText } from "./checks/release-claims.ts";
import { rulesInWorkingTree } from "./checks/lib/rules-index.ts";

export const CLAIMS_FILE = "release/claims.yaml";
export const HARNESS_PREVIEW = "https://raw.githubusercontent.com/tutors-sdk/tutors-release-harness/main-preview";
/** The first line of the release pull request's claims comment: how the workflow finds the one it keeps. */
export const COMMENT_MARKER = "<!-- tutors-release-claims-proposal -->";

/** What the harness keeps beside a forecast as claims-proposed.json (harness 1.68.0). */
export interface ClaimsProposal {
  schemaVersion: 1;
  ranAt: string;
  production: string;
  candidate: string;
  claimsSha256: string;
  added: { artefact: string; scope: string; reason: string; prs: string[]; how: string; covers: number }[];
  removed: { artefact: string; scope: string; label: string }[];
  needsPerson: { key: string; covers: number; why: string; scope: string }[];
  changed: boolean;
}

/** An entry of the harness's reports/index.json, as far as this reads it. */
export interface ForecastEntry {
  id: string;
  mode: string;
  ranAt: string;
  runUrl?: string;
  proposal?: { added: number; removed: number; needsPerson: number; changed: boolean };
}

/** Why a plan skips: `stale` waits for the next forecast; the others need nothing, or a person. */
export type SkipCause = "no-forecast" | "no-proposal" | "no-change" | "stale" | "invalid";

export type ProposalPlan =
  { kind: "apply"; candidate: string; message: string; claims: string; comment: string } | { kind: "skip"; cause: SkipCause; reason: string; comment?: string };

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** The newest release-mode run the index keeps: the forecast to read (index.json lists runs newest first). */
export function newestForecast(index: unknown): ForecastEntry | undefined {
  const runs = (index as { runs?: unknown } | null)?.runs;
  if (!Array.isArray(runs)) return undefined;
  return (runs as ForecastEntry[]).filter((r) => r && r.mode === "release").sort((x, y) => y.ranAt.localeCompare(x.ranAt))[0];
}

/**
 * What to do with the newest forecast's proposal; pure, so the steps can drive it.
 *
 * `main` is release/claims.yaml as main holds it now. The proposal was made from the file the forecast judged
 * (`claimsSha256`): when main's file has moved since, applying the proposal would undo that change, so nothing is
 * applied and the next forecast proposes again. A proposed file `pnpm check:release-claims` would refuse is not
 * applied either. `ruleIds` are the Rule ids main defines, as the check resolves them.
 */
export function planProposal(input: { forecast?: ForecastEntry; proposal?: ClaimsProposal; proposed?: string; main: string; ruleIds?: ReadonlySet<string> }): ProposalPlan {
  const { forecast, proposal, proposed, main } = input;
  if (!forecast) return { kind: "skip", cause: "no-forecast", reason: "the harness keeps no Main to RC forecast" };
  if (!forecast.proposal || !proposal || proposed === undefined)
    return {
      kind: "skip",
      cause: "no-proposal",
      reason: `the newest forecast (${forecast.id}) proposes no claims: it was kept before harness 1.68.0, or judged no claims file`
    };
  const skip = (cause: SkipCause, reason: string): ProposalPlan => ({
    kind: "skip",
    cause,
    reason,
    comment: proposalComment(proposal, forecast, { applied: false, reason, cause })
  });
  if (!proposal.changed)
    return skip("no-change", `the newest forecast (${proposal.candidate}) proposes no change to ${CLAIMS_FILE}: ${proposal.needsPerson.length} cause(s) need a person`);
  if (sha256(main) !== proposal.claimsSha256)
    return skip("stale", `${CLAIMS_FILE} on main has changed since the forecast judged it (${proposal.candidate}): the next forecast proposes again`);
  const errors = validateClaimsText(proposed, input.ruleIds);
  if (errors.length) return skip("invalid", `the proposed ${CLAIMS_FILE} would fail pnpm check:release-claims: ${errors.join("; ")}`);
  return {
    kind: "apply",
    candidate: proposal.candidate,
    message: `chore(release): claims from the Main to RC forecast ${proposal.candidate}`,
    claims: proposed,
    comment: proposalComment(proposal, forecast, { applied: true })
  };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The forecast's page on the harness's main-preview branch. */
const forecastUrl = (forecast: ForecastEntry) =>
  `${HARNESS_PREVIEW.replace("raw.githubusercontent.com", "github.com").replace("/main-preview", "/tree/main-preview")}/reports/${forecast.id}`;

/**
 * The release pull request's one claims comment, found again by COMMENT_MARKER: what the forecast traced and to which
 * PR, what it took out, what still needs a person, and whether it was applied.
 */
export function proposalComment(p: ClaimsProposal, forecast: ForecastEntry, status: { applied: true } | { applied: false; reason: string; cause: SkipCause }): string {
  const out = [COMMENT_MARKER, `## Release claims from the Main to RC forecast \`${p.candidate}\``, ""];
  if (status.applied) {
    out.push(
      `Applied to \`${CLAIMS_FILE}\` on this pull request: the forecast judged \`${p.candidate}\` beside production \`${p.production}\` (${p.ranAt.slice(0, 16).replace("T", " ")} UTC).`
    );
  } else if (status.cause === "stale") {
    out.push(`**Waiting for the next forecast.** Not applied: ${status.reason}.`);
  } else {
    out.push(`Not applied: ${status.reason}.`);
  }
  out.push(
    "",
    `Forecast: ${forecastUrl(forecast)}${forecast.runUrl ? ` · [run](${forecast.runUrl})` : ""}`,
    "",
    `### Added: ${plural(p.added.length, "claim")}, each traced to the PR that made it`,
    ""
  );
  if (!p.added.length) out.push("None.");
  for (const a of p.added)
    out.push(`- \`${a.artefact}\` \`${a.scope}\`: ${a.how === "declared" ? "declared by" : "traced to the code of"} ${a.prs.join(", ")} (${plural(a.covers, "difference")})`);
  out.push("", `### Removed: ${plural(p.removed.length, "claim")} production already ships`, "");
  if (!p.removed.length) out.push("None.");
  for (const r of p.removed) out.push(`- ${r.label}`);
  out.push("", `### Still needs a person: ${plural(p.needsPerson.length, "cause")} no PR explains`, "");
  if (!p.needsPerson.length) out.push("None: with these claims, the forecast has nothing unclaimed.");
  else out.push(`These still fail the release until a claim naming their Rule or CHANGELOG entry, or a fix, lands on main in a pull request:`, "");
  for (const n of p.needsPerson) out.push(`- \`${n.key}\` (${plural(n.covers, "difference")}, scope \`${n.scope}\`): ${n.why}`);
  out.push(
    "",
    `Kept by \`release-please.yml\` (its \`claims\` job), after every rewrite of this pull request and at 06:23 and 17:23 UTC. A change made to \`${CLAIMS_FILE}\` on this branch is replaced: change it on main. Claims that change after a candidate was cut need a new candidate.`
  );
  // The forecast's text is data: no @mention in it reaches anyone (a zero-width space after every @).
  return `${out.join("\n").replaceAll("@", `@${String.fromCharCode(0x200b)}`)}\n`;
}

async function fetchText(url: string): Promise<string | undefined> {
  const res = await fetch(url);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** The newest forecast and its proposal, read from the harness's main-preview branch. */
export async function readForecast(base = HARNESS_PREVIEW): Promise<{ forecast?: ForecastEntry; proposal?: ClaimsProposal; proposed?: string }> {
  const index = await fetchText(`${base}/reports/index.json`);
  const forecast = newestForecast(index ? JSON.parse(index) : undefined);
  if (!forecast?.proposal) return { ...(forecast ? { forecast } : {}) };
  const json = await fetchText(`${base}/reports/${forecast.id}/claims-proposed.json`);
  const proposed = await fetchText(`${base}/reports/${forecast.id}/claims-proposed.yaml`);
  return { forecast, ...(json ? { proposal: JSON.parse(json) as ClaimsProposal } : {}), ...(proposed !== undefined ? { proposed } : {}) };
}

async function main(argv: string[]): Promise<number> {
  const at = argv.indexOf("--out");
  const outDir = at >= 0 ? argv[at + 1] : undefined;
  const plan = planProposal({ ...(await readForecast()), main: readFileSync(CLAIMS_FILE, "utf8"), ruleIds: new Set(rulesInWorkingTree().keys()) });
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    const summary = plan.kind === "apply" ? { kind: plan.kind, candidate: plan.candidate, message: plan.message } : { kind: plan.kind, cause: plan.cause, reason: plan.reason };
    writeFileSync(join(outDir, "plan.json"), `${JSON.stringify(summary, null, 2)}\n`);
    if (plan.kind === "apply") writeFileSync(join(outDir, "claims.yaml"), plan.claims);
    if (plan.comment) writeFileSync(join(outDir, "comment.md"), plan.comment);
  }
  process.stdout.write(`${plan.kind === "apply" ? `apply: ${plan.message}` : `skip: ${plan.reason}`}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exit(2);
    }
  );
}
