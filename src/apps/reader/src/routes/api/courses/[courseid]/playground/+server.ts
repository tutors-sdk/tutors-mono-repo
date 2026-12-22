import { error, json, type RequestHandler } from "@sveltejs/kit";
import { authorize } from "#lib/server/api/access.ts";
import { noContent, readJson, requireDb, requireUser, valid } from "#lib/server/api/http.ts";
import {
  countSnapshots,
  listSnapshots,
  MAX_SNAPSHOTS_PER_STUDENT,
  PLAYGROUND_RUNTIMES,
  playgroundFiles,
  readSnapshot,
  removeSnapshot,
  saveSnapshot
} from "#lib/server/api/playground.ts";
import * as check from "#lib/server/api/validate.ts";

/** The largest hand-in accepted; the generator inlines at most 256 KiB per file. */
const MAX_PLAYGROUND_BYTES = 1024 * 1024;

const course = (params: Record<string, string>) => valid(check.courseId(params.courseid), "courseId is required");

/**
 * The caller's own hand-in for one playground, or, with all=true, every hand-in for it,
 * which only the course's educators may read.
 */
export const GET: RequestHandler = async ({ params, url, locals }) => {
  const user = await requireUser(locals);
  const courseId = course(params);
  const loRoute = valid(check.loRoute(url.searchParams.get("route")), "route is required");
  const db = requireDb();
  if (url.searchParams.get("all") === "true") {
    if (!(await authorize(user, "playground:view", { kind: "course", courseId }))) error(403, "Only the course's educators read handed-in work");
    return json({ snapshots: await listSnapshots(db, courseId, loRoute) });
  }
  return json({ snapshot: await readSnapshot(db, user.login, courseId, loRoute) });
};

/** Hands in the signed-in student's workspace; the student is always the session's, whatever the body says. */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
  const user = await requireUser(locals);
  const courseId = course(params);
  const body = await readJson(request, MAX_PLAYGROUND_BYTES);
  const loRoute = valid(check.loRoute(body.loRoute), "loRoute is required");
  const runtime = PLAYGROUND_RUNTIMES.find((r) => r === body.runtime);
  if (!runtime) error(400, "runtime is python, javascript or typescript");
  const entry = valid(check.text(body.entry, 128), "entry is required");
  const files = valid(playgroundFiles(body.files), "files is a list of {path, content}");
  if (body.lastOutput !== undefined && typeof body.lastOutput !== "string") error(400, "lastOutput is text");
  if (body.lastOk !== undefined && body.lastOk !== null && typeof body.lastOk !== "boolean") error(400, "lastOk is true, false or null");
  const db = requireDb();
  if (!(await readSnapshot(db, user.login, courseId, loRoute)) && (await countSnapshots(db, user.login)) >= MAX_SNAPSHOTS_PER_STUDENT) {
    error(409, `You can keep at most ${MAX_SNAPSHOTS_PER_STUDENT} handed-in playgrounds; withdraw one first`);
  }
  await saveSnapshot(db, user, {
    courseId,
    loRoute,
    runtime,
    entry,
    files,
    lastOutput: (body.lastOutput as string | undefined) ?? "",
    lastOk: (body.lastOk as boolean | null | undefined) ?? null,
    live: body.live === true
  });
  return noContent();
};

/** Withdraws the signed-in student's own hand-in. */
export const DELETE: RequestHandler = async ({ params, request, locals }) => {
  const user = await requireUser(locals);
  const courseId = course(params);
  const body = await readJson(request);
  const loRoute = valid(check.loRoute(body.loRoute), "loRoute is required");
  await removeSnapshot(requireDb(), user.login, courseId, loRoute);
  return noContent();
};
