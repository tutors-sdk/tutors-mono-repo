/**
 * Prints, as a JSON array, the folders the generator leaves out of the course at the given path.
 * An ES module (.mts) run in its own process by tools/scripts/checks/validate-corpus.ts: the generator awaits at its top
 * level, which a CommonJS script (every .ts under tools/scripts/) cannot load.
 *
 *   tsx tools/scripts/checks/lib/gen-dropped-cli.mts <course folder>
 */
import process from "node:process";
import { droppedByGen } from "./gen-dropped.mts";

process.stdout.write(JSON.stringify(droppedByGen(process.argv[2])) + "\n");
