/**
 * Compares SvelteKit reader builds between baseline (main branch) and candidate (current).
 * Uses the Vite manifest to detect chunk changes and size regressions.
 *
 * Baseline: build from main branch via git stash/worktree
 * Candidate: build from current working tree
 */

import { cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fail, flags, run as runCommand } from "./lib.ts";
import type { ComparisonResult } from "../comparators/json-comparator.ts";

const args = flags({ report: "" });

const WORK_DIR = resolve("./tests/release/.release-work");
const BASELINE_BUILD = resolve(`${WORK_DIR}/reader-baseline`);
const CANDIDATE_BUILD = resolve(`${WORK_DIR}/reader-candidate`);
const SIZE_REGRESSION_THRESHOLD = 5; // percent

interface ManifestEntry {
  file: string;
  src?: string;
  isEntry?: boolean;
  css?: string[];
  imports?: string[];
}

type ViteManifest = Record<string, ManifestEntry>;

function buildReader(outputDir: string, label: string): void {
  process.stdout.write(`[reader-${label}] Building reader app...\n`);

  const result = runCommand("pnpm", ["--filter", "tutors-reader...", "build"]);
  if (result.status !== 0) fail(`[reader-${label}] Build failed: ${result.stderr}`);

  // Copy build output to work dir
  // The baseline is main, which may be from before the move to src/ (apps/reader).
  const buildOutputDir = resolve(existsSync("./src/apps/reader") ? "./src/apps/reader/.svelte-kit/output" : "./apps/reader/.svelte-kit/output");
  if (!existsSync(buildOutputDir)) fail(`[reader-${label}] Build output not found at ${buildOutputDir}`);
  rmSync(outputDir, { recursive: true, force: true });
  cpSync(buildOutputDir, outputDir, { recursive: true });
  process.stdout.write(`[reader-${label}] Build output copied to ${outputDir}\n`);
}

function findManifest(buildDir: string): ViteManifest | null {
  const candidates = [
    `${buildDir}/.vite/manifest.json`,
    `${buildDir}/client/.vite/manifest.json`,
  ];

  for (const path of candidates) {
    try {
      const content = readFileSync(path, "utf8");
      return JSON.parse(content) as ViteManifest;
    } catch { /* try next */ }
  }
  return null;
}

function compareManifests(baseline: ViteManifest, candidate: ViteManifest): ComparisonResult[] {
  const results: ComparisonResult[] = [];
  const baselineKeys = new Set(Object.keys(baseline));
  const candidateKeys = new Set(Object.keys(candidate));

  for (const key of baselineKeys) {
    if (!candidateKeys.has(key)) {
      results.push({
        path: `manifest:${key}`,
        severity: "warning",
        message: `Chunk removed: ${baseline[key].file}`,
      });
    }
  }

  for (const key of candidateKeys) {
    if (!baselineKeys.has(key)) {
      results.push({
        path: `manifest:${key}`,
        severity: "info",
        message: `New chunk: ${candidate[key].file}`,
      });
    }
  }

  for (const key of baselineKeys) {
    if (!candidateKeys.has(key)) continue;

    const base = baseline[key];
    const cand = candidate[key];

    if (base.file !== cand.file) {
      results.push({
        path: `manifest:${key}`,
        severity: "info",
        message: `Chunk hash changed: ${base.file} → ${cand.file}`,
      });
    }

    const baseCss = new Set(base.css ?? []);
    const candCss = new Set(cand.css ?? []);
    for (const css of baseCss) {
      if (!candCss.has(css)) {
        results.push({
          path: `manifest:${key}`,
          severity: "info",
          message: `CSS removed: ${css}`,
        });
      }
    }
    for (const css of candCss) {
      if (!baseCss.has(css)) {
        results.push({
          path: `manifest:${key}`,
          severity: "info",
          message: `CSS added: ${css}`,
        });
      }
    }
  }

  return results;
}

function compareChunkSizes(baselineDir: string, candidateDir: string, baseline: ViteManifest, candidate: ViteManifest): ComparisonResult[] {
  const results: ComparisonResult[] = [];

  for (const key of Object.keys(baseline)) {
    if (!(key in candidate)) continue;

    const baseFile = baseline[key].file;
    const candFile = candidate[key].file;

    try {
      const baseStat = statSync(`${baselineDir}/client/${baseFile}`);
      const candStat = statSync(`${candidateDir}/client/${candFile}`);

      const sizeDelta = candStat.size - baseStat.size;
      const pctChange = baseStat.size > 0
        ? (sizeDelta / baseStat.size) * 100
        : 0;

      if (Math.abs(pctChange) > SIZE_REGRESSION_THRESHOLD) {
        results.push({
          path: `size:${key}`,
          severity: pctChange > SIZE_REGRESSION_THRESHOLD ? "warning" : "info",
          message: `Size ${pctChange > 0 ? "increased" : "decreased"} by ${Math.abs(pctChange).toFixed(1)}%: ${baseStat.size} → ${candStat.size} bytes`,
        });
      }
    } catch {
      // chunk file may not exist at expected location
    }
  }

  return results;
}

function run() {
  process.stdout.write("╔══════════════════════════════════════════════════════╗\n");
  process.stdout.write("║          Reader Build Comparison                     ║\n");
  process.stdout.write("╚══════════════════════════════════════════════════════╝\n\n");

  // Build candidate from current working tree
  buildReader(CANDIDATE_BUILD, "candidate");

  // Stash current changes, build baseline from main, restore
  process.stdout.write("\n[reader-baseline] Stashing changes and checking out main...\n");
  const didStash = runCommand("git", ["stash", "--include-untracked"]).stdout.includes("Saved working directory");

  try {
    if (runCommand("git", ["checkout", "main"]).status !== 0) fail("[reader-baseline] Failed to checkout main");
    buildReader(BASELINE_BUILD, "baseline");
  } finally {
    // Always restore original state
    if (runCommand("git", ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim() === "main") runCommand("git", ["checkout", "-"]);
    if (didStash) runCommand("git", ["stash", "pop"]);
  }

  // Compare Vite manifests
  process.stdout.write("\nComparing build manifests...\n");
  const baselineManifest = findManifest(BASELINE_BUILD);
  const candidateManifest = findManifest(CANDIDATE_BUILD);

  if (!baselineManifest || !candidateManifest) {
    process.stderr.write("[reader] Could not find Vite manifest in one or both builds.\n");
    if (!baselineManifest) process.stderr.write("  Missing: baseline\n");
    if (!candidateManifest) process.stderr.write("  Missing: candidate\n");
    process.exit(1);
  }

  const manifestResults = compareManifests(baselineManifest, candidateManifest);
  const sizeResults = compareChunkSizes(BASELINE_BUILD, CANDIDATE_BUILD, baselineManifest, candidateManifest);
  const allResults = [...manifestResults, ...sizeResults];

  const errors = allResults.filter((r) => r.severity === "error");
  const warnings = allResults.filter((r) => r.severity === "warning");
  const info = allResults.filter((r) => r.severity === "info");

  process.stdout.write(`\n${"─".repeat(60)}\n`);
  process.stdout.write(`Results: ${errors.length} errors, ${warnings.length} warnings, ${info.length} info\n`);

  for (const r of allResults) {
    const icon = r.severity === "error" ? "✗" : r.severity === "warning" ? "⚠" : "ℹ";
    process.stdout.write(`  ${icon} ${r.path}: ${r.message}\n`);
  }

  if (args.report) {
    const reportPath = resolve(args.report);
    writeFileSync(
      reportPath,
      JSON.stringify({ errors, warnings, info }, null, 2)
    );
    process.stdout.write(`\nReport written to ${reportPath}\n`);
  }

  if (warnings.length > 0) {
    process.stderr.write(`\n${warnings.length} size regressions or chunk changes to review.\n`);
  } else {
    process.stdout.write("\nNo significant build differences detected.\n");
  }
}

run();
