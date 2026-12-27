import { starterCourseId, type StarterAnswers } from "@tutors/tutors-create/starter";
import { buildStarterZip } from "./starter-zip.ts";

/** Where the reader's server builds a starter course (Rule 0813). */
const STARTER_ZIP_ROUTE = "/create/course.zip";

/**
 * The starter course's .zip: built by the reader's server from the answers alone. A reader served as plain files
 * (the static build Tutors Studio carries) has no server, so there the same build runs in the browser instead.
 * Problems come back as an Error whose message is written for the lecturer.
 */
export async function fetchStarterZip(answers: StarterAnswers, fetcher: typeof fetch = fetch): Promise<{ name: string; zip: Blob }> {
  const name = `${starterCourseId(answers)}.zip`;
  const response = await fetcher(STARTER_ZIP_ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answers) });
  if (response.ok) return { name, zip: await response.blob() };
  if (response.status === 404 || response.status === 405) {
    const built = await buildStarterZip(answers);
    if (!built.ok) throw new Error(built.errors.map((finding) => finding.message).join(" "));
    return { name, zip: new Blob([Uint8Array.from(built.zip)], { type: "application/zip" }) };
  }
  if (response.status === 422) {
    const body = (await response.json().catch(() => ({}))) as { problems?: { message: string }[]; findings?: { message: string }[] };
    const messages = [...(body.problems ?? []), ...(body.findings ?? [])].map((entry) => entry.message);
    if (messages.length > 0) throw new Error(messages.join(" "));
  }
  throw new Error("");
}

/** Builds the course's .zip and hands it to the browser as a download; answers the file's name. */
export async function downloadStarterZip(answers: StarterAnswers): Promise<string> {
  const { name, zip } = await fetchStarterZip(answers);
  const url = URL.createObjectURL(zip);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return name;
}
