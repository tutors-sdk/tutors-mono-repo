/**
 * Builds the E2E fixture course with the repo's own scaffolder and generator,
 * so the journeys never depend on GitHub or Netlify.
 *
 *   pnpm exec tsx tests/e2e-stack/fixture-course/build.mts [outDir]
 *
 * An ES module (.mts): the generator awaits at its top level.
 *
 * Output (default tests/e2e-stack/work/course, git-ignored): tutors.json plus
 * assets, ready for serve.mjs. The spec below is the contract the journeys rely
 * on (`fixture` in tests/e2e-stack/journeys/stack.ts); change both together.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { confinedPath } from "../../../tools/scripts/lib/confine.mjs";
import { writeCourseToFilesystem } from "../../../src/course/creation/src/scaffolder.ts";
import { copyAssets, generateDynamicCourse, parseCourse } from "../../../src/course/generator/src/tutors.ts";

export const FIXTURE_SPEC = {
  courseName: "Runway Fixture Course",
  lecturerName: "Tutors CI",
  courseId: "runway-fixture",
  unitCount: 1,
  includeSide: false,
  topicsPerUnit: 2,
  includeNotes: true,
  includeLabs: true,
  includeCalendar: false,
  includeEnrollment: false,
  includeGitignore: false,
  includeReadme: false,
  readmeDescription: ""
};

// The output folder is emptied first, so it must be in the repository or the temporary folder.
const outDir = confinedPath(process.argv[2] ?? fileURLToPath(new URL("../work/course", import.meta.url)), [fileURLToPath(new URL("../../..", import.meta.url)), tmpdir()]);
// Scaffold into a temp dir, outside the repo. (Generators before the dotted-path
// fix also corrupted every lab step id under a dotted directory such as .claude.)
const srcDir = mkdtempSync(join(tmpdir(), "tutors_fixture_"));

rmSync(outDir, { recursive: true, force: true });
writeCourseToFilesystem(FIXTURE_SPEC, srcDir);
// The scaffolder nests the course under its id, as `tutors create` does.
const courseDir = `${srcDir}/${FIXTURE_SPEC.courseId}`;

// Math and a diagram on the lab's second step, so the journeys prove KaTeX and
// Mermaid still render now that the reader loads them on demand.
await writeFile(
  `${courseDir}/unit-1/topic-01/book-lab-01/01.Step-01.md`,
  ["", "## Renderers", "", "Euler's identity: $e^{i\\pi} + 1 = 0$.", "", "```mermaid", "flowchart LR", "  accTitle: Read then practise", "  Read --> Practise", "```", ""].join(
    "\n"
  ),
  { flag: "a" }
);

// The generator resolves course files relative to the working directory, as the tutors CLI does.
process.chdir(courseDir);
const [course, lr] = parseCourse(courseDir);
await generateDynamicCourse(course, outDir);
copyAssets(lr, outDir);
process.stdout.write(`fixture course written to ${outDir}\n`);
