/**
 * POST /api/courses/:courseid/notices: an educator sends a short notice that every reader of the course
 * sees as a toast (issue #78). Body: { title, description, actionUrl?, actionLabel? }.
 * 401 signed out, 400 malformed, 403 not an educator of the course, 429 more than one a minute,
 * 503 when Realtime is not configured. The reader's server publishes it; browsers only listen.
 */
import { error, json, type RequestHandler } from "@sveltejs/kit";
import { randomUUID } from "node:crypto";
import log from "@tutors/logger";
import { noticeLimiter, publishNotice } from "@tutors/community/services/course-signals.server.ts";
import { readJson, requireDb, requireUser, valid } from "../../../../../lib/server/api/http.ts";
import { authorize } from "../../../../../lib/server/api/access.ts";
import * as check from "../../../../../lib/server/api/validate.ts";

const limiter = noticeLimiter();

function actionUrl(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const url = valid(check.text(value, 2048), "actionUrl is at most 2048 characters");
  // Same-site paths, or http(s) links; never javascript: or data: URLs.
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
  } catch {
    // falls through
  }
  error(400, "actionUrl is a path or an http(s) link");
}

export const POST: RequestHandler = async ({ params, request, locals }) => {
  const user = await requireUser(locals);
  const courseId = valid(check.courseId(params.courseid), "courseId is malformed");
  const body = await readJson(request, 8 * 1024);
  const title = valid(check.text(body.title, 80), "title is required, at most 80 characters");
  const description = valid(check.text(body.description, 280), "description is required, at most 280 characters");
  const url = actionUrl(body.actionUrl);
  const label = body.actionLabel === undefined || body.actionLabel === "" ? undefined : valid(check.text(body.actionLabel, 24), "actionLabel is at most 24 characters");
  if (!(await authorize(user, "broadcast", { kind: "course", courseId }))) error(403, "Only an educator of this course can send it a notice");
  const db = requireDb();
  const now = Date.now();
  if (!limiter.allow(user.login, courseId, now)) error(429, "One notice a minute; try again shortly");
  const notice = { id: randomUUID(), courseId, title, description, actionUrl: url, actionLabel: label, senderName: user.name || user.login, sentAt: now };
  try {
    await publishNotice(db, notice);
  } catch (cause) {
    log.error("Course notice failed", { courseId, error: cause });
    error(502, "The notice could not be sent");
  }
  log.info("Course notice sent", { courseId });
  return json({ id: notice.id, sentAt: now }, { status: 202, headers: { "cache-control": "private, no-store" } });
};
