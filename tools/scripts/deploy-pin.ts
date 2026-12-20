/**
 * Pin the deploy overlays to a published release, by digest.
 *
 *   pnpm deploy:pin 16.3.0              # resolve, verify, rewrite operate/deploy/k8s/overlays/*
 *   pnpm deploy:pin 16.3.0 --dry-run    # resolve and verify, change nothing
 *
 * Run it after the vX.Y.Z tag has been pushed and image-build.yml has published
 * quay.io/tutors-sdk/tutors-<app>:X.Y.Z. For each overlay it asks the registry
 * which digest that tag is, checks the digest is signed by image-build.yml
 * (cosign verify, by digest), and writes `newTag` and `digest` side by side.
 * It also writes release/deployed.json (tag, the commit v<version> names, the time
 * of the pin, the four digests): what the release harness reads as production
 * (`--baseline prod`), and what pnpm check:deploy-pins holds to the overlays.
 * Last, it moves release/claims.yaml's claims to release/claims/<version>.yaml and
 * resets the list (tools/scripts/release-claims-archive.ts), since they now describe production.
 * Then open a pull request; deploy.yml verifies the same pins again and, once the
 * pull request is merged and the rollout confirmed, tells the release harness.
 *
 * Needs docker (buildx) and cosign 3 or later on the PATH. The registry is public.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEPLOYED_FILE, deployedFindings, deployedRecord, overlayPinFindings, pinOverlayText, readDeployed, readOverlays, renderDeployed } from "./checks/deploy-pins.ts";
import { resolveDigest, verifySignature } from "./checks/lib/registry.ts";
import { REPO_ROOT } from "./checks/lib/repo.ts";
import { archiveClaimsIn } from "./release-claims-archive.ts";

const args = process.argv.slice(2);
const version = args.find((arg) => !arg.startsWith("-"))?.replace(/^v/, "");
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  process.stderr.write("usage: pnpm deploy:pin <X.Y.Z> [--dry-run]   (a release; not a release candidate)\n");
  process.exit(2);
}
const dryRun = args.includes("--dry-run");

let commit: string;
try {
  commit = execFileSync("git", ["rev-parse", "--verify", "--quiet", `refs/tags/v${version}^{commit}`], { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own git
} catch {
  process.stderr.write(`FAIL: v${version} is not a tag in this clone, so ${DEPLOYED_FILE} cannot name its commit. Run git fetch origin --tags.\n`);
  process.exit(1);
}

const overlays = readOverlays();
const rewrites: { file: string; text: string }[] = [];
let failed = false;

for (const { app, file, images } of overlays) {
  const image = images[0]?.newName;
  if (typeof image !== "string") {
    process.stderr.write(`FAIL ${app}: ${file} has no images[0].newName to pin\n`);
    failed = true;
    continue;
  }
  try {
    const digest = resolveDigest(`${image}:${version}`);
    const unsigned = verifySignature(`${image}@${digest}`);
    if (unsigned) throw new Error(`not signed by image-build.yml: ${unsigned}`);
    const path = join(REPO_ROOT, file);
    rewrites.push({ file: path, text: pinOverlayText(readFileSync(path, "utf8"), version, digest) });
    process.stdout.write(`ok   ${app.padEnd(10)} ${image}:${version}@${digest}\n`);
  } catch (error) {
    process.stderr.write(`FAIL ${app}: ${image}:${version}: ${(error as Error).message.split("\n")[0]}\n`);
    failed = true;
  }
}

if (failed) {
  process.stderr.write("\nNothing was written. Is the vX.Y.Z tag pushed, and has image-build.yml finished for all four apps?\n");
  process.exit(1);
}
if (dryRun) {
  process.stdout.write("\n--dry-run: nothing was written.\n");
  process.exit(0);
}
// All four resolved and verified: write together, so a failure cannot leave a mixed pin.
for (const { file, text } of rewrites) writeFileSync(file, text);

const packageVersion: string = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).version;
const { findings: pinFindings, pins } = overlayPinFindings(readOverlays(), { packageVersion });
const findings = [...pinFindings];
if (findings.length === 0) {
  writeFileSync(join(REPO_ROOT, DEPLOYED_FILE), renderDeployed(deployedRecord({ pins, commit, deployedAt: new Date() })));
  findings.push(...deployedFindings(pins, readDeployed()));
}
if (findings.length > 0) {
  process.stderr.write("\nThe rewritten overlays fail the pin check:\n");
  for (const finding of findings) process.stderr.write(`  ${finding}\n`);
  process.exit(1);
}
process.stdout.write(`${archiveClaimsIn(REPO_ROOT, version)}\n`);
process.stdout.write(`\nPinned ${overlays.length} overlays to ${version} and wrote ${DEPLOYED_FILE}. Next: pnpm check:k8s, commit, open a pull request.\n`);
