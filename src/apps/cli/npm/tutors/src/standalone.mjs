// The release programs' main script (Rule 0778): the tutors command line, every package compiled in.
import { runTutors } from "../../../jsr/tutors-cli/src/run.ts";

process.exitCode = await runTutors(process.argv.slice(2));
