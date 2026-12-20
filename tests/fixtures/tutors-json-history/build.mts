/**
 * Writes the tutors.json that each generator release produces for the synthetic corpus course, so the reader is
 * tested against files lecturers' builds really contain (Rule 0269).
 *
 *   pnpm exec tsx tests/fixtures/tutors-json-history/build.mts <version>=<git ref> ...
 *   pnpm exec tsx tests/fixtures/tutors-json-history/build.mts 5.4.0=v17.2.0
 *
 * A course stays published as built, so live courses carry tutors.json from many generator releases at once. Each
 * release's generator library is built from the tree at its git ref by tools/scripts/release/tutors-at.mjs and run on a
 * copy of the course. The releases up to 5.3.0 were written, the same way, from their JSR packages
 * (versions.json records each source); those files are committed, so tests never touch the network.
 * Output: <version>/tutors.json beside this script, plus versions.json recording what ran.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generatorFolders, layoutAt, pathIn } from "../../../tools/scripts/lib/layout.mjs";
import { bundleTutorsAt } from "../../../tools/scripts/release/tutors-at.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "../../..");
const course = join(here, "../../generator/corpus/synthetic-course");
const releases = process.argv.slice(2).map((arg) => arg.split("=") as [string, string]);
if (releases.length === 0 || releases.some(([version, ref]) => !version || !ref)) {
  process.stderr.write("Usage: tsx tests/fixtures/tutors-json-history/build.mts <version>=<git ref> ...\n");
  process.exit(2);
}

const ran: Record<string, string> = {};
for (const [version, ref] of releases) {
  const work = mkdtempSync(join(tmpdir(), "tutors-history-"));
  const tree = join(work, "tree");
  mkdirSync(tree);
  // Every release up to 18.0.0 has its generator under packages/jsr; later ones under src/course.
  const layout = layoutAt(ref, repo);
  execFileSync("git", ["archive", "--format=tar", "-o", join(work, "tree.tar"), ref, ...generatorFolders(layout)], { cwd: repo }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own git
  execFileSync("tar", ["-xf", "../tree.tar"], { cwd: tree }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own tar
  const lib = await bundleTutorsAt(tree, pathIn(layout, "src/course/generator/src/tutors.ts"), join(work, "gen.mjs"));
  const gen = await import(pathToFileURL(lib).href);
  // A dot-free folder: older releases took lab step ids from the first "." in the absolute path.
  const root = join(work, "synthetic-course");
  cpSync(course, root, { recursive: true });
  // 4.x returned the course; 5.x returns [course, learningResource].
  const parsed = gen.parseCourse(root, true);
  const lo = Array.isArray(parsed) ? parsed[0] : parsed;
  const out = join(here, version);
  mkdirSync(out, { recursive: true });
  // As generateDynamicCourse writes it.
  writeFileSync(join(out, "tutors.json"), JSON.stringify(lo));
  ran[version] = `git:${ref}`;
  process.stdout.write(`${version}: ${readFileSync(join(out, "tutors.json")).length} bytes\n`);
}
const index = join(here, "versions.json");
let previous: Record<string, string> = {};
try {
  previous = JSON.parse(readFileSync(index, "utf8"));
} catch {
  /* first run */
}
writeFileSync(index, `${JSON.stringify({ ...previous, ...ran }, null, 2)}\n`);
