/**
 * Snippets a student shares with their course (issue #155).
 *
 * POST: a signed-in student shares a snippet. 401 signed out, 400 malformed, 413 over 400 KB, 429 after
 * three in an hour, 503 when saving is not configured. The server then publishes a ping that names no
 * one, so an open snippet dashboard knows to read again.
 * GET ?courseId=: the course's unexpired snippets, for its educators only (401, 403), from the reader
 * or the time app (PRIVATE_API_ALLOWED_ORIGINS, with the reader's session cookie).
 */
import { error, json, type RequestHandler } from "@sveltejs/kit";
import * as env from "$app/env/public";
import log from "@tutors/logger";
import { publishSnippetShared } from "@tutors/community/services/course-signals.server.ts";
import { readJson, requireDb, requireUser, sessionUser, valid } from "../../../lib/server/api/http.ts";
import { allowedOrigins, authorization } from "../../../lib/server/api/access.ts";
import { AuthorizationUnavailableError } from "../../../lib/server/api/authorization.ts";
import { serviceClient } from "../../../lib/server/api/service-client.ts";
import * as check from "../../../lib/server/api/validate.ts";
import { MAX_SNIPPET_BYTES, readSnippets, recentSnippetCount, saveSnippet, SNIPPET_TTL_MS, SNIPPETS_PER_HOUR } from "../../../lib/server/api/snippets.ts";

/** MAX_SNIPPET_BYTES of content and 8 KiB for the other fields, as a number the body-size check can read. */
const MAX_BODY_BYTES = 408192;

export const POST: RequestHandler = async ({ request, locals }) => {
  if (env.PUBLIC_ANON_MODE === "TRUE") error(403, "Snippet sharing is off in anonymous mode");
  const user = await requireUser(locals);
  const body = await readJson(request, MAX_BODY_BYTES);
  const courseId = valid(check.courseId(body.courseId), "courseId is required");
  const filename = valid(check.text(body.filename, 200), "filename is required, at most 200 characters");
  if (typeof body.content !== "string" || !body.content.trim()) error(400, "content is required");
  const content = body.content;
  if (new TextEncoder().encode(content).byteLength > MAX_SNIPPET_BYTES) error(413, "Snippet too large");
  const optional = (value: unknown, max: number, name: string): string | null => {
    if (value === undefined || value === null || value === "") return null;
    return valid(check.text(value, max), `${name} is at most ${max} characters`);
  };
  const title = optional(body.title, 500, "title");
  const loRoute = body.loRoute === undefined || body.loRoute === "" ? null : valid(check.loRoute(body.loRoute), "loRoute is malformed");
  const loTitle = optional(body.loTitle, 500, "loTitle");

  const db = requireDb();
  const now = Date.now();
  const recent = await recentSnippetCount(db, user.login, courseId, now);
  if (recent !== null && recent >= SNIPPETS_PER_HOUR) error(429, "You have shared too many snippets recently. Please try again later.");
  const saved = await saveSnippet(db, { courseId, login: user.login, name: user.name, filename, content, title, loRoute, loTitle }, now);
  if (!saved) error(500, "Failed to save snippet. Please try again.");

  try {
    await publishSnippetShared(db, { id: saved.id, courseId, sentAt: now });
  } catch (cause) {
    // The snippet is saved; the dashboard still shows it on its next read.
    log.warn("Snippet ping failed", { courseId, error: cause });
  }
  log.info("Snippet shared", { courseId });
  return json({ id: saved.id, expiresAt: saved.expiresAt, ttlMs: SNIPPET_TTL_MS, courseId }, { status: 201 });
};

function corsHeaders(request: Request, url: URL): Record<string, string> | null {
  const origin = request.headers.get("origin");
  if (!origin || origin === url.origin) return {};
  if (!allowedOrigins().includes(origin)) return null;
  return { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" };
}

function answer(status: number, body: unknown, headers: Record<string, string>): Response {
  return json(body, { status, headers: { ...headers, "cache-control": "private, no-store" } });
}

export const GET: RequestHandler = async ({ request, url, locals }) => {
  const cors = corsHeaders(request, url);
  if (!cors) return answer(403, { message: "This origin may not read snippets" }, {});
  const courseId = check.courseId(url.searchParams.get("courseId"));
  if (!courseId) return answer(400, { message: "courseId is required" }, cors);
  const user = await sessionUser(locals);
  if (!user) return answer(401, { message: "Sign in to the reader to see shared snippets" }, cors);
  let educator: boolean;
  try {
    educator = await authorization().can(user, "analytics:view", { kind: "course", courseId });
  } catch (e) {
    if (e instanceof AuthorizationUnavailableError) return answer(503, { message: "Could not read who teaches this course from its host; try again shortly" }, cors);
    throw e;
  }
  if (!educator) return answer(403, { message: "Only this course's educators see shared snippets" }, cors);
  const db = serviceClient();
  if (!db) return answer(503, { message: "Snippet sharing is not configured on this server" }, cors);
  const rows = await readSnippets(db, courseId, Date.now());
  if (!rows) return answer(502, { message: "Could not read snippets" }, cors);
  return answer(200, rows, cors);
};

export const OPTIONS: RequestHandler = async ({ request, url }) => {
  const cors = corsHeaders(request, url);
  if (!cors) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET", "access-control-max-age": "600" } });
};
