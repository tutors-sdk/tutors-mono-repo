/**
 * The page that plays an imported SCORM package for the Tutors reader.
 *
 * A SCO finds its LMS by walking up `window.parent` to an `API` object, and that walk only works within one
 * origin. The reader cannot be that origin: a package is a course author's script, and on the reader's origin it
 * would run as the signed-in student. So each package gets a small player page on the course's own host, beside
 * the package, that publishes the browser-local run-time (lms-runtime.ts) and frames the package. The reader
 * frames that page. Progress stays in the learner's browser, on the course host, as it does in a tutors-lite site.
 */

import type { Lo, Scorm } from "@tutors/tutors-model-lib";
import { escapeXml } from "./manifest.ts";
import { buildLmsRuntimeScript, LMS_RUNTIME_FILE } from "./lms-runtime.ts";
import { SCORM_CONTENT_FOLDER } from "./package.ts";
import { writeFile } from "../utils/file-utils.ts";

/** The player page's name, in each SCORM learning object's folder. */
export const SCORM_PLAYER_FILE = "play.html";

const COURSE_URL = "https://{{COURSEURL}}";

/** The learning object's folder below the course root ("topic-01/scorm-quiz"), from its launch URL; null when it has none. */
export function scormFolder(lo: Scorm): string | null {
  const launch = lo.scorm;
  if (!launch?.startsWith(COURSE_URL)) return null;
  const marker = `/${SCORM_CONTENT_FOLDER}/`;
  const at = launch.indexOf(marker);
  if (at < 0) return null;
  const folder = launch.slice(COURSE_URL.length, at).replace(/^\/+/, "");
  if (!folder || folder.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) return null;
  return folder;
}

/** A value inside an inline script: JSON, with `<` escaped so no string can close the script element. */
function scriptValue(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** The player page for one package, `depth` folders below the course root. */
export function buildScormPlayerPage(lo: Scorm, depth: number): string {
  const root = "../".repeat(depth);
  const config = `{ version: ${scriptValue(lo.scormVersion)}, courseId: location.host, loId: ${scriptValue(lo.route)}, masteryScore: ${scriptValue(lo.masteryScore ?? "")} }`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeXml(lo.title ?? "SCORM")}</title>
<style>html, body, iframe { margin: 0; width: 100%; height: 100%; border: 0; display: block; }</style>
<script>window.TUTORS_SCORM = ${config};</script>
<script src="${root}${LMS_RUNTIME_FILE}"></script>
</head>
<body>
<iframe title="${escapeXml(lo.title ?? "SCORM")}" src="./${SCORM_CONTENT_FOLDER}/${escapeXml(encodeURI(lo.scormFile))}" allowfullscreen></iframe>
</body>
</html>
`;
}

function scormLos(lo: Lo): Scorm[] {
  const children = ((lo as { los?: Lo[] }).los ?? []) as Lo[];
  return children.flatMap((child) => (child.type === "scorm" ? [child as Scorm] : scormLos(child)));
}

/**
 * Writes a player page beside every imported package in the course, and the run-time once at the course root.
 * @returns the folders a player was written to
 */
export function generateScormPlayers(course: Lo, destFolder: string): string[] {
  const written: string[] = [];
  for (const lo of scormLos(course)) {
    const folder = lo.scormFile ? scormFolder(lo) : null;
    if (!folder) continue;
    writeFile(`${destFolder}/${folder}`, SCORM_PLAYER_FILE, buildScormPlayerPage(lo, folder.split("/").length));
    written.push(folder);
  }
  if (written.length > 0) writeFile(destFolder, LMS_RUNTIME_FILE, buildLmsRuntimeScript());
  return written;
}
