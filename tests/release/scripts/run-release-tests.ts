/**
 * Release test orchestrator.
 * Runs the full regression pipeline: fetch → generate → compare.
 *
 * Usage:
 *   pnpm exec tsx tests/release/scripts/run-release-tests.ts --mode=cli --ref=v17.1.0
 *   pnpm exec tsx tests/release/scripts/run-release-tests.ts --mode=reader
 *   pnpm exec tsx tests/release/scripts/run-release-tests.ts --mode=all --ref=v17.1.0
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { flags, tsx } from "./lib.ts";

const args = flags({ mode: "all", ref: "" });

const mode = args.mode as "cli" | "reader" | "all";

interface StepResult {
  name: string;
  passed: boolean;
  duration: number;
  error?: string;
}

const results: StepResult[] = [];

function runStep(name: string, script: string, extraArgs: string[] = []): boolean {
  process.stdout.write(`\n${"═".repeat(60)}\n`);
  process.stdout.write(`  ${name}\n`);
  process.stdout.write(`${"═".repeat(60)}\n\n`);

  const start = performance.now();
  const [node, cli] = tsx(resolve("."));
  const result = spawnSync(node, [cli, script, ...extraArgs], { stdio: "inherit" });
  const duration = performance.now() - start;

  const passed = result.status === 0;
  results.push({
    name,
    passed,
    duration,
    error: passed ? undefined : `Exit code: ${result.status}`,
  });

  if (!passed) {
    process.stderr.write(`\n✗ ${name} FAILED (${(duration / 1000).toFixed(1)}s)\n`);
  } else {
    process.stdout.write(`\n✓ ${name} passed (${(duration / 1000).toFixed(1)}s)\n`);
  }

  return passed;
}

function runCli(): boolean {
  const fetchOk = runStep(
    "Fetch Reference Course",
    "tests/release/scripts/fetch-reference-course.ts"
  );
  if (!fetchOk) return false;

  const baselineOk = runStep(
    "Generate Baseline (generator at the release tag)",
    "tests/release/scripts/generate-baseline.ts",
    [`--ref=${args.ref}`]
  );
  if (!baselineOk) return false;

  const candidateOk = runStep(
    "Generate Candidate (local CLI)",
    "tests/release/scripts/generate-candidate.ts"
  );
  if (!candidateOk) return false;

  const compareOk = runStep(
    "Compare CLI Artifacts",
    "tests/release/scripts/compare-artifacts.ts"
  );

  return compareOk;
}

function runReader(): boolean {
  const compareOk = runStep(
    "Compare Reader Builds",
    "tests/release/scripts/compare-reader-builds.ts"
  );
  return compareOk;
}

function run() {
  process.stdout.write("╔══════════════════════════════════════════════════════╗\n");
  process.stdout.write("║          Tutors Release Regression Tests             ║\n");
  process.stdout.write("╚══════════════════════════════════════════════════════╝\n");
  process.stdout.write(`\n  Mode:    ${mode}\n`);
  process.stdout.write(`  Baseline: ${args.ref || "(none given)"}\n\n`);

  let allPassed = true;

  if (mode === "cli" || mode === "all") {
    const cliPassed = runCli();
    if (!cliPassed) allPassed = false;
  }

  if (mode === "reader" || mode === "all") {
    const readerPassed = runReader();
    if (!readerPassed) allPassed = false;
  }

  // Print summary table
  process.stdout.write(`\n${"═".repeat(60)}\n`);
  process.stdout.write("  SUMMARY\n");
  process.stdout.write(`${"═".repeat(60)}\n`);
  process.stdout.write(`\n  ${"Step".padEnd(40)} ${"Status".padEnd(10)} Duration\n`);
  process.stdout.write(`  ${"─".repeat(40)} ${"─".repeat(10)} ${"─".repeat(8)}\n`);

  for (const r of results) {
    const status = r.passed ? "PASS" : "FAIL";
    const duration = `${(r.duration / 1000).toFixed(1)}s`;
    process.stdout.write(`  ${r.name.padEnd(40)} ${status.padEnd(10)} ${duration}\n`);
  }

  const totalDuration = results.reduce((sum, r) => sum + r.duration, 0);
  process.stdout.write(`\n  Total: ${(totalDuration / 1000).toFixed(1)}s\n`);

  if (allPassed) {
    process.stdout.write("\n  RESULT: ALL PASSED\n");
  } else {
    process.stderr.write("\n  RESULT: FAILED\n");
    const failures = results.filter((r) => !r.passed);
    for (const f of failures) {
      process.stderr.write(`    ✗ ${f.name}: ${f.error}\n`);
    }
  }

  process.stdout.write("\n");
  process.exit(allPassed ? 0 : 1);
}

run();
