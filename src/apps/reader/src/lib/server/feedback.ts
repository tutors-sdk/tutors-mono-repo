/**
 * The reader server's lecturer feedback: the Supabase store over the service-role client and the
 * course access rules read from each course's published tutors.json. Feedback is off (503 "not
 * kept") in anonymous mode or when PRIVATE_SUPABASE_SERVICE_ROLE_KEY is not set.
 */
import * as publicEnv from "$app/env/public";
import { courseAccessReader, feedbackApi, supabaseFeedbackStore, type FeedbackStore } from "@tutors/feedback/server";
import { courseJsonUrl } from "#lib/server/api/authorization.ts";
import { serviceSupabase } from "#lib/server/supabase-service.ts";

/** A site's one DNS label: letters, digits and inner hyphens, at most 63 characters. */
const SITE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/**
 * Where a course's tutors.json is published, or null for a course id this server will not fetch.
 * The address comes from the reader's own course lookup (courseJsonUrl), narrowed to a bare Netlify
 * site name or its one-level site host, always over https, so a signed-in caller cannot point the
 * server at a loopback, private or internal host.
 */
export function tutorsJsonUrl(courseId: string): string | null {
  const url = courseJsonUrl(courseId);
  if (!url) return null;
  const [site, ...domain] = new URL(url).hostname.split(".");
  return domain.length === 2 && SITE.test(site) ? url : null;
}

let store: FeedbackStore | null | undefined;

function feedbackStore(): FeedbackStore | null {
  if (store !== undefined) return store;
  // The reader's one service-role client (it bypasses RLS and keeps no session); null without the key.
  const client = publicEnv.PUBLIC_ANON_MODE === "TRUE" ? null : serviceSupabase();
  store = client ? supabaseFeedbackStore(client) : null;
  return store;
}

/** One cache of course access rules for the server's lifetime, five minutes per course. */
const accessOf = courseAccessReader({ courseUrl: tutorsJsonUrl });

/** The feedback API for one request, reading courses with the request's fetch. */
export function feedback(fetchFn: typeof fetch) {
  return feedbackApi({ store: feedbackStore(), accessOf: (courseId) => accessOf(courseId, (url) => fetchFn(url)) });
}
