/**
 * Fetches or updates the tutors-reference-course from GitHub.
 * Used as the golden input for artifact regression testing.
 *
 * Output: tests/release/.release-work/reference-course/
 */
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { fail, run } from "./lib.ts";

const REPO_URL = "https://github.com/tutors-sdk/tutors-reference-course.git";
const WORK_DIR = "./tests/release/.release-work";
const LOCAL_PATH = `${WORK_DIR}/reference-course`;

function clone() {
  process.stdout.write(`[fetch] Cloning reference course from ${REPO_URL}...\n`);
  const result = run("git", ["clone", "--depth=1", REPO_URL, LOCAL_PATH]);
  if (result.status !== 0) fail(`[fetch] Clone failed: ${result.stderr}`);
  process.stdout.write("[fetch] Reference course cloned.\n");
}

mkdirSync(WORK_DIR, { recursive: true });
if (existsSync(LOCAL_PATH) && statSync(LOCAL_PATH).isDirectory()) {
  process.stdout.write("[fetch] Reference course exists, pulling latest...\n");
  if (run("git", ["-C", LOCAL_PATH, "pull", "--ff-only"]).status !== 0) {
    process.stderr.write("[fetch] Pull failed, re-cloning...\n");
    rmSync(LOCAL_PATH, { recursive: true, force: true });
    clone();
  } else {
    process.stdout.write("[fetch] Reference course updated.\n");
  }
} else {
  clone();
}
