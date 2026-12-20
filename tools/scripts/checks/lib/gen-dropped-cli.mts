/**
 * Prints, as a JSON array, the folders the generator leaves out of the course at the given path.
 * An ES module (.mts) run in its own process by tools/scripts/checks/validate-corpus.ts: the generator awaits at its top
 * level, which a CommonJS script (every .ts under tools/scripts/) cannot load.
 *
 *   tsx tools/scripts/checks/lib/gen-dropped-cli.mts <course folder>
 */
import process from "node:process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { confinedPath } from "../../lib/confine.mjs";
import { droppedByGen } from "./gen-dropped.mts";

// The course folder validate-corpus.ts materialised: in the repository or the temporary folder, with forward slashes as
// it gives them.
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
const course = confinedPath(process.argv[2], [repo, tmpdir()]).replaceAll("\\", "/");
process.stdout.write(JSON.stringify(droppedByGen(course)) + "\n");
