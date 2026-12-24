/**
 * PUT /api/courses/:courseid/locks: lock or unlock one learning object, from Educator Control (Rules 0630-0632).
 * Body: { loRoute, locked, releaseAt? }. releaseAt is the UTC instant a lock opens by itself (Rules 0960-0961);
 * without it the lock has no schedule, and an earlier one is cleared. Only a signed-in educator of the published course may change a lock
 * (requireEducator: 401, 400, 502, 403); locked_by is their GitHub login from the session, never from the body.
 * Writes tutors_content_locks with the server-only service key: 503 (before the educator check) when it is
 * not configured, 502 when the write fails. Reading locks stays in the browser with the anon key.
 */
import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import log from "@tutors/logger";
import { writeLock } from "#lib/server/api/store.ts";
import { requireEducator } from "#lib/server/educator.ts";
import { serviceSupabase } from "#lib/server/supabase-service.ts";
import type { RequestHandler } from "./$types";

const lockSchema = z
  .object({ loRoute: z.string().min(1).max(512), locked: z.boolean(), releaseAt: z.iso.datetime().nullish() })
  .refine(({ locked, releaseAt }) => locked || !releaseAt);

export const PUT: RequestHandler = async ({ locals, params, fetch, request }) => {
  const courseId = params.courseid;
  // No database means nothing to write or protect: the browser keeps its localStorage copy, as in a
  // reader without Supabase. Answer that before the educator check so it needs no network.
  const db = serviceSupabase();
  if (!db) error(503, "Content locks are unavailable.");
  const { actor } = await requireEducator({ locals, courseId, fetch, action: "change content locks" });
  const body = lockSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) error(400, "Expected { loRoute, locked } and, for a lock only, releaseAt as a UTC time such as 2027-01-11T09:00:00Z.");
  const { loRoute, locked, releaseAt } = body.data;
  const dbError = await writeLock(db, { login: actor.login, courseId, loRoute, locked, releaseAt: releaseAt ? new Date(releaseAt).toISOString() : null });
  if (dbError) {
    log.error("Content lock write failed", { courseId, loRoute, error: dbError });
    error(502, "Could not save the content lock.");
  }
  return json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
};
