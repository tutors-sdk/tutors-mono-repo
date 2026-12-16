/**
 * Generates JSON artifacts with the production generator: the one at a release tag (default: the latest release,
 * which the workflow resolves and fetches), built from that tag's source by tools/scripts/release/tutors-at.mjs.
 * These serve as the baseline for artifact regression comparison.
 *
 *   tsx tests/release/scripts/generate-baseline.ts --ref=v17.1.0
 *
 * The generator requires course.md in the CWD and writes ./json/; the output moves to .release-work/baseline/.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { generatorFolders, layoutAt, pathIn } from "../../../tools/scripts/lib/layout.mjs";
import { fail, flags, run } from "./lib.ts";

const args = flags({ ref: "" });
const REPO_ROOT = resolve(".");
const WORK_DIR = resolve("./tests/release/.release-work");
const COURSE_DIR = resolve(`${WORK_DIR}/reference-course`);
const OUTPUT_DIR = resolve(`${WORK_DIR}/baseline`);
const TREE = resolve(`${WORK_DIR}/baseline-tree`);

if (!args.ref) fail("[baseline] Pass --ref=<release tag> (the workflow resolves the latest release).");
process.stdout.write(`[baseline] Generating with the generator at ${args.ref}\n`);
if (!existsSync(`${COURSE_DIR}/course.md`)) fail("[baseline] Reference course not found. Run fetch-reference-course.ts first.");

rmSync(TREE, { recursive: true, force: true });
mkdirSync(TREE, { recursive: true });
// A release from before the move (18.0.0 and earlier) has its generator under packages/jsr.
const layout = layoutAt(args.ref, REPO_ROOT);
const archive = run("git", ["archive", "--format=tar", "-o", `${TREE}.tar`, args.ref, ...generatorFolders(layout)], REPO_ROOT);
if (archive.status !== 0) fail(`[baseline] git archive ${args.ref} failed: ${archive.stderr}`);
if (run("tar", ["-xf", `../baseline-tree.tar`], TREE).status !== 0) fail("[baseline] Could not unpack the tree.");
rmSync(`${TREE}.tar`, { force: true });

const program = `${TREE}/tutors.mjs`;
const bundled = run(process.execPath, [`${REPO_ROOT}/tools/scripts/release/tutors-at.mjs`, TREE, pathIn(layout, "src/course/generator/tutors/main.ts"), program], REPO_ROOT);
if (bundled.status !== 0) fail(`[baseline] Could not build the generator at ${args.ref}: ${bundled.stderr}`);

rmSync(OUTPUT_DIR, { recursive: true, force: true });
rmSync(`${COURSE_DIR}/json`, { recursive: true, force: true });
process.stdout.write(`[baseline] Running the generator in ${COURSE_DIR}...\n`);
const result = run(process.execPath, [program], COURSE_DIR);
if (result.status !== 0) fail(`[baseline] Generation failed: ${result.stderr}`);
if (!existsSync(`${COURSE_DIR}/json`)) fail("[baseline] No json/ directory produced by the generator.");
renameSync(`${COURSE_DIR}/json`, OUTPUT_DIR);
process.stdout.write(`[baseline] Artifacts moved to ${OUTPUT_DIR}\n`);
