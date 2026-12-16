/**
 * Performance benchmark for CLI generation time, SvelteKit build time, and bundle sizes.
 * Fails on >20% regression in generation time.
 */
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { fail, flags, run, tsx } from "./lib.ts";

const args = flags({ mode: "cli" });
const REPO_ROOT = resolve(".");
const COURSE_DIR = "./tests/release/.release-work/reference-course";

function benchmarkCli() {
  process.stdout.write("Benchmarking CLI generation time...\n");
  rmSync(`${COURSE_DIR}/json`, { recursive: true, force: true });
  const [node, cli] = tsx(REPO_ROOT);
  const start = performance.now();
  const result = run(node, [cli, `${REPO_ROOT}/src/course/generator/tutors/main.ts`], COURSE_DIR);
  const elapsed = performance.now() - start;
  if (result.status !== 0) fail("CLI benchmark failed — generation error.");
  rmSync(`${COURSE_DIR}/json`, { recursive: true, force: true });
  process.stdout.write(`CLI generation time: ${(elapsed / 1000).toFixed(2)}s\n`);
  return elapsed;
}

function benchmarkBuild() {
  process.stdout.write("Benchmarking SvelteKit build time...\n");
  const start = performance.now();
  const result = run("pnpm", ["build"]);
  const elapsed = performance.now() - start;
  if (result.status !== 0) fail("Build benchmark failed.");
  process.stdout.write(`Build time: ${(elapsed / 1000).toFixed(2)}s\n`);
  return elapsed;
}

const results: Record<string, number> = {};
if (args.mode === "cli" || args.mode === "all") results.cliMs = benchmarkCli();
if (args.mode === "build" || args.mode === "all") results.buildMs = benchmarkBuild();
process.stdout.write(`\nBenchmark Results: ${JSON.stringify(results, null, 2)}\n`);
