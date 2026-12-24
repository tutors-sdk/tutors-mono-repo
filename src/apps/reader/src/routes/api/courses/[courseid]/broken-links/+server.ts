/**
 * /api/courses/:courseid/broken-links: pages a course does not have, reported from the page not found error
 * (Rules 0972 to 0977).
 *   POST   { route, from }  a signed-in student the course admits; nothing stored says who reported it
 *   GET                     the course's educators: the list, latest first
 *   DELETE { route }        the course's educators: this one is fixed
 */
import { error, json } from "@sveltejs/kit";
import { admitted, authorize } from "#lib/server/api/access.ts";
import { noContent, readJson, requireDb, requireUser, valid } from "#lib/server/api/http.ts";
import { brokenPageLimit } from "#lib/server/api/rate-limit.ts";
import { brokenPages, removeBrokenPage, reportBrokenPage } from "#lib/server/api/store.ts";
import * as check from "#lib/server/api/validate.ts";
import type { RequestHandler } from "./$types";

// A course's site name is the same in any case, so its reports are kept under one.
const courseOf = (params: { courseid: string }) => valid(check.courseId(params.courseid), "courseId is malformed").toLowerCase();

async function educatorsCourse(locals: App.Locals, params: { courseid: string }): Promise<string> {
  const user = await requireUser(locals);
  const courseId = courseOf(params);
  if (!(await authorize(user, "broken-links:manage", { kind: "course", courseId }))) error(403, "Only this course's educators can see its broken links");
  return courseId;
}

export const POST: RequestHandler = async ({ request, locals, params }) => {
  const user = await requireUser(locals);
  const turn = brokenPageLimit.take(user.login);
  if (!turn.allowed) return json({ message: "Too many reports; try again shortly" }, { status: 429, headers: { "retry-after": String(turn.retryAfterSeconds) } });
  const courseId = courseOf(params);
  const body = await readJson(request, 4096);
  const route = valid(check.pagePath(body.route), "route is a path in the reader");
  const admission = await admitted(user, courseId);
  if (admission === null) error(404, "No published course with that id");
  if (!admission) error(403, "This course does not admit you");
  if (!(await reportBrokenPage(requireDb(), courseId, route, check.pagePath(body.from)))) error(409, "This course's list of broken links is full");
  return noContent();
};

export const GET: RequestHandler = async ({ locals, params }) => {
  const courseId = await educatorsCourse(locals, params);
  return json({ brokenPages: await brokenPages(requireDb(), courseId) }, { headers: { "Cache-Control": "private, no-store" } });
};

export const DELETE: RequestHandler = async ({ request, locals, params }) => {
  const courseId = await educatorsCourse(locals, params);
  const body = await readJson(request, 4096);
  await removeBrokenPage(requireDb(), courseId, valid(check.pagePath(body.route), "route is a path in the reader"));
  return noContent();
};
