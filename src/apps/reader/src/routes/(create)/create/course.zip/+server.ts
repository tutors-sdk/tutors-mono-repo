import { error, json, type RequestHandler } from "@sveltejs/kit";
import { checkStarter, readStarterAnswers } from "@tutors/tutors-create/starter";
import { readJson } from "../../../../lib/server/api/http.ts";
import { buildStarterZip } from "../starter-zip.ts";

/**
 * A starter course's answers are words only. The largest the wizard allows, 30 topics of 12 cards with every title,
 * line and web address at 300 characters, is about 1 MB of JSON before escapes, so 2 MB takes any course it allows.
 */
const MAX_ANSWERS_BYTES = 2 * 1024 * 1024;

/**
 * The starter course as a .zip (Rule 0813): the lecturer's answers in, the course's folders and files out. Nothing is
 * uploaded but words, nothing is stored, and no sign-in is needed. Problems with the answers come back as 422 with
 * each one named, and a course that would fail `tutors validate` is never sent.
 */
export const POST: RequestHandler = async ({ request }) => {
  const answers = readStarterAnswers(await readJson(request, MAX_ANSWERS_BYTES));
  if (answers === null) error(400, "Expected the course's answers");
  const problems = checkStarter(answers);
  if (problems.length > 0) return json({ problems }, { status: 422 });
  const built = await buildStarterZip(answers);
  if (!built.ok) return json({ findings: built.errors }, { status: 422 });
  return new Response(new Blob([Uint8Array.from(built.zip)]), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${built.courseId}.zip"`,
      "cache-control": "no-store"
    }
  });
};
