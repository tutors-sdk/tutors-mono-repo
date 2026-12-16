// @tutors/tutors-lite on JSR forwards to the tutors npm package (Rule 0807, issue #640). Tutors left JSR and Deno
// for npm and Node; this keeps `deno run -A jsr:@tutors/tutors-lite` in an existing course's netlify.toml building
// the course's website with the same code as `npx tutors website`.
import { runTutors } from "npm:tutors@^5.4.0";

Deno.exitCode = await runTutors(["website", ...Deno.args]);
