import process from "node:process";
import { runTutorsScorm } from "./src/run.ts";
import { versionLine } from "./src/version.ts";

// exitCode, not exit(): let stdout and stderr drain before the process ends.
process.exitCode = await runTutorsScorm(process.cwd());
process.stdout.write(`${versionLine}\n`);
