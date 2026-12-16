// @tutors/tutors on JSR forwards to the tutors npm package (Rule 0807, issue #640). Tutors left JSR and Deno for
// npm and Node; this keeps `deno run -A jsr:@tutors/tutors` in an existing course's netlify.toml building the course
// with the same code as `npx tutors build`. New courses run `npx --yes tutors@5 build`.
import { runTutors } from "npm:tutors@^5.4.0";

Deno.exitCode = await runTutors(["build", ...Deno.args]);
