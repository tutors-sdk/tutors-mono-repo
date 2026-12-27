import { strToU8, zipSync } from "fflate";
import type { Finding } from "@tutors/course-rules";
import { starterCourseFiles, starterCourseId, type StarterAnswers } from "@tutors/tutors-create/starter";
import { checkGeneratedFiles } from "@tutors/course/validation";

export type BuiltStarter = { ok: true; courseId: string; zip: Uint8Array; findings: Finding[] } | { ok: false; errors: Finding[] };

/**
 * The starter course zipped under one folder named for the course, as the lecturer unzips it, after course-rules has
 * checked the very files in it: warnings (a talk waiting for its PDF is V023) go with it, errors stop it.
 */
export async function buildStarterZip(answers: StarterAnswers): Promise<BuiltStarter> {
  const files = starterCourseFiles(answers);
  const findings = await checkGeneratedFiles(files);
  const errors = findings.filter((finding) => finding.severity === "error");
  if (errors.length > 0) return { ok: false, errors };
  const courseId = starterCourseId(answers);
  const entries = Object.fromEntries(files.map((file) => [`${courseId}/${file.relativePath}`, strToU8(file.content)]));
  return { ok: true, courseId, zip: zipSync(entries), findings };
}
