/**
 * Generates JSON artifacts using the generator in this checkout (src/course/generator/tutors/main.ts, under tsx).
 * These are compared against the baseline to detect regressions.
 */
import { existsSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fail, run, tsx } from "./lib.ts";

const REPO_ROOT = resolve(".");
const WORK_DIR = resolve("./tests/release/.release-work");
const COURSE_DIR = resolve(`${WORK_DIR}/reference-course`);
const OUTPUT_DIR = resolve(`${WORK_DIR}/candidate`);
const LOCAL_CLI = resolve(`${REPO_ROOT}/src/course/generator/tutors/main.ts`);

process.stdout.write("[candidate] Generating with local CLI...\n");
process.stdout.write(`[candidate] CLI: ${LOCAL_CLI}\n`);
if (!existsSync(`${COURSE_DIR}/course.md`)) fail("[candidate] Reference course not found. Run fetch-reference-course.ts first.");
if (!existsSync(LOCAL_CLI)) fail(`[candidate] Local CLI not found at ${LOCAL_CLI}`);

rmSync(OUTPUT_DIR, { recursive: true, force: true });
rmSync(`${COURSE_DIR}/json`, { recursive: true, force: true });
process.stdout.write(`[candidate] Running local CLI in ${COURSE_DIR}...\n`);
const [node, cli] = tsx(REPO_ROOT);
const result = run(node, [cli, LOCAL_CLI], COURSE_DIR);
if (result.status !== 0) fail(`[candidate] Generation failed: ${result.stderr}`);
if (!existsSync(`${COURSE_DIR}/json`)) fail("[candidate] No json/ directory produced by CLI.");
renameSync(`${COURSE_DIR}/json`, OUTPUT_DIR);
process.stdout.write(`[candidate] Artifacts moved to ${OUTPUT_DIR}\n`);
