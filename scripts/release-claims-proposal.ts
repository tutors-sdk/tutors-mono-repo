/**
 * The next release's claims pull request, from the Main to RC forecast (issue #679, Rules 0841-0844).
 *
 * Every night the release harness judges main as if it were cut today (Main to RC) and, since harness 1.68.0,
 * keeps beside the forecast the claims it proposes: release/claims.yaml as the forecast judged it, with a claim
 * for each cause a PR explains (declared in its CHANGELOG line, or traced to its code) and the claims production
 * already ships taken out. Causes no PR explains are listed for a person and never claimed.
 *
 * release-claims-proposal.yml runs this after the forecast. It reads the newest forecast on the harness's
 * `main-preview` branch and plans one of two things: write the proposed file to release/claims.yaml on the
 * `claims/next` branch and open or update its pull request, or do nothing and say why. Merging that pull request
 * is the review: 18.0.0 was cut with `claims: []` and its release run failed on 250 unclaimed differences the
 * forecasts had already traced to their PRs.
 *
 *   pnpm release:claims:proposal [--out dir]
 *
 * prints the plan; with --out it writes claims.yaml, body.md and plan.json there for the workflow.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { validateClaimsText } from "./checks/release-claims.ts";
import { rulesInWorkingTree } from "./checks/lib/rules-index.ts";

export const CLAIMS_FILE = "release/claims.yaml";
export const PROPOSAL_BRANCH = "claims/next";
export const HARNESS_PREVIEW = "https://raw.githubusercontent.com/tutors-sdk/tutors-release-harness/main-preview";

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

export type ProposalPlan = { kind: "open"; candidate: string; title: string; body: string; claims: string } | { kind: "skip"; reason: string };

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
 * (`claimsSha256`): when main's file has moved since, writing the proposal would undo that change, so nothing is
 * opened and the next forecast proposes again. A proposed file `pnpm check:release-claims` would refuse is not opened
 * either. `ruleIds` are the Rule ids main defines, as the check resolves them.
 */
export function planProposal(input: { forecast?: ForecastEntry; proposal?: ClaimsProposal; proposed?: string; main: string; ruleIds?: ReadonlySet<string> }): ProposalPlan {
  const { forecast, proposal, proposed, main } = input;
  if (!forecast) return { kind: "skip", reason: "the harness keeps no Main to RC forecast" };
  if (!forecast.proposal || !proposal || proposed === undefined)
    return { kind: "skip", reason: `the newest forecast (${forecast.id}) proposes no claims: it was kept before harness 1.68.0, or judged no claims file` };
  if (!proposal.changed)
    return { kind: "skip", reason: `the newest forecast (${proposal.candidate}) proposes no change to ${CLAIMS_FILE}: ${proposal.needsPerson.length} cause(s) need a person` };
  if (sha256(main) !== proposal.claimsSha256)
    return { kind: "skip", reason: `${CLAIMS_FILE} on main has changed since the forecast judged it (${proposal.candidate}): the next forecast proposes again` };
  const errors = validateClaimsText(proposed, input.ruleIds);
  if (errors.length) return { kind: "skip", reason: `the proposed ${CLAIMS_FILE} would fail pnpm check:release-claims: ${errors.join("; ")}` };
  const title = `chore(release): claims for the next release from Main to RC ${proposal.candidate}`;
  return { kind: "open", candidate: proposal.candidate, title, body: proposalBody(proposal, forecast), claims: proposed };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The pull request's body: what the forecast traced, what it took out, and what still needs a person. */
export function proposalBody(p: ClaimsProposal, forecast: ForecastEntry): string {
  const out = [
    `The release harness's Main to RC forecast judged \`${p.candidate}\` beside production \`${p.production}\` (${p.ranAt.slice(0, 16).replace("T", " ")} UTC) and proposes these changes to \`${CLAIMS_FILE}\` (issue #679).`,
    "",
    `Forecast: ${HARNESS_PREVIEW.replace("raw.githubusercontent.com", "github.com").replace("/main-preview", "/tree/main-preview")}/reports/${forecast.id}${forecast.runUrl ? ` · [run](${forecast.runUrl})` : ""}`,
    "",
    `### Added: ${plural(p.added.length, "claim")}, each traced to the PR that made it`,
    ""
  ];
  if (!p.added.length) out.push("None.");
  for (const a of p.added)
    out.push(`- \`${a.artefact}\` \`${a.scope}\`: ${a.how === "declared" ? "declared by" : "traced to the code of"} ${a.prs.join(", ")} (${plural(a.covers, "difference")})`);
  out.push("", `### Removed: ${plural(p.removed.length, "claim")} production already ships`, "");
  if (!p.removed.length) out.push("None.");
  for (const r of p.removed) out.push(`- ${r.label}`);
  out.push("", `### Not claimed: ${plural(p.needsPerson.length, "cause")} no PR explains`, "");
  if (!p.needsPerson.length) out.push("None: with this merged, the forecast has nothing unclaimed.");
  else out.push("These still fail the release until a claim naming their Rule, or a fix, lands:", "");
  for (const n of p.needsPerson) out.push(`- \`${n.key}\` (${plural(n.covers, "difference")}, scope \`${n.scope}\`): ${n.why}`);
  out.push(
    "",
    `Opened by \`release-claims-proposal.yml\`. Each forecast rewrites this branch from main, so a change made here is replaced: change ${CLAIMS_FILE} on main instead, or merge this first.`
  );
  return `${out.join("\n")}\n`;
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
    writeFileSync(join(outDir, "plan.json"), `${JSON.stringify(plan.kind === "open" ? { kind: plan.kind, candidate: plan.candidate, title: plan.title } : plan, null, 2)}\n`);
    if (plan.kind === "open") {
      writeFileSync(join(outDir, "claims.yaml"), plan.claims);
      writeFileSync(join(outDir, "body.md"), plan.body);
    }
  }
  process.stdout.write(`${plan.kind === "open" ? `open: ${plan.title}` : `skip: ${plan.reason}`}\n`);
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
