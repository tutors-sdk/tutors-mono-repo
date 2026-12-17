/**
 * The reader server's learning insights: the read over the insights views with the service-role
 * client, and the course access rules read from each course's published tutors.json. Insights are
 * off (503 "not kept") in anonymous mode or when PRIVATE_SUPABASE_SERVICE_ROLE_KEY is not set.
 * Tutors Time asks from its own origin (PUBLIC_TIME_ORIGIN) with the reader's session.
 */
import * as publicEnv from "$app/env/public";
import { courseAccessReader } from "@tutors/feedback/server";
import { tutorsJsonUrl } from "#lib/server/feedback.ts";
import { serviceSupabase } from "#lib/server/supabase-service.ts";
import { insightsApi, supabaseInsightsRead, type InsightsRead } from "@tutors/insights/server";
import { siteUrls } from "@tutors/ui-primitives/utils/site-urls";

let read: InsightsRead | null | undefined;

function insightsRead(): InsightsRead | null {
  if (read !== undefined) return read;
  const client = publicEnv.PUBLIC_ANON_MODE?.trim().toUpperCase() === "TRUE" ? null : serviceSupabase();
  read = client ? supabaseInsightsRead(client) : null;
  return read;
}

/** One cache of course access rules for the server's lifetime, five minutes per course. */
const accessOf = courseAccessReader({ courseUrl: tutorsJsonUrl });

/**
 * The insights API for one request, reading courses with the request's fetch. A redirect is not
 * followed, so a course site cannot send the reader's server to another host; it reads as a course
 * that cannot be read.
 */
export function insights(fetchFn: typeof fetch) {
  return insightsApi({ read: insightsRead(), accessOf: (courseId) => accessOf(courseId, (url) => fetchFn(url, { redirect: "manual" })) });
}

/**
 * Tutors Time's origin, the one other origin that may read insights with the session: PUBLIC_TIME_ORIGIN,
 * or the reader's own default for Tutors Time (siteUrls.time) when it is not set.
 */
function timeOrigin(): string {
  const origin = publicEnv.PUBLIC_TIME_ORIGIN?.trim() || siteUrls.time;
  return origin.endsWith("/") ? origin.slice(0, -1) : origin;
}

/**
 * The CORS headers for a request from the reader's own pages (none needed) or from Tutors Time;
 * null for any other origin, which is refused.
 */
export function insightsCors(request: Request, url: URL): Record<string, string> | null {
  const origin = request.headers.get("origin");
  if (!origin || origin === url.origin) return {};
  if (origin !== timeOrigin()) return null;
  return { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" };
}
