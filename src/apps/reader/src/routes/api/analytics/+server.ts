import { error, type RequestHandler } from "@sveltejs/kit";
import { now } from "@tutors/runtime";
import { noContent, readJson, requireDb, requireTurn, requireUser, valid } from "../../../lib/server/api/http.ts";
import { analyticsLimit } from "../../../lib/server/api/rate-limit.ts";
import { recordPageLoad, recordTick } from "../../../lib/server/api/store.ts";
import * as check from "../../../lib/server/api/validate.ts";

export const POST: RequestHandler = async ({ request, locals }) => {
  const user = await requireUser(locals);
  requireTurn(analyticsLimit, user.login);
  const body = await readJson(request);
  const courseId = valid(check.courseId(body.courseId), "courseId is required");
  const day = valid(check.calendarDay(body.day, now()), "day must be the browser's local date, yyyy-mm-dd");
  const db = requireDb();
  if (body.kind === "page-load") {
    const loId = valid(check.loRoute(body.loId), "loId is required");
    const loType = valid(check.loType(body.loType), "loType is required");
    await recordPageLoad(db, user.login, { courseId, loId, loType, day });
  } else if (body.kind === "tick") {
    const loId = body.loId === undefined || body.loId === null ? null : valid(check.loRoute(body.loId), "loId is malformed");
    await recordTick(db, user.login, { courseId, loId, day });
  } else {
    error(400, 'kind is "page-load" or "tick"');
  }
  return noContent();
};
