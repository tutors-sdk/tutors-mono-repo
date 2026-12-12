// @tutors/tutors-create on JSR forwards to the tutors npm package (Rule 0807, issue #640). Tutors left JSR and Deno
// for npm and Node; this keeps `deno run -A jsr:@tutors/tutors-create validate` (and rewire, import and the
// creator) working with the same code as `npx tutors validate`.
import { runTutors } from "npm:tutors@^5.4.0";

const [first] = Deno.args;
const passed = first === "validate" || first === "rewire" || first === "import" ? Deno.args : ["create", ...Deno.args];
Deno.exitCode = await runTutors(passed);
