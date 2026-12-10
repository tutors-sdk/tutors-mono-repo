/**
 * The reader server's lecturer feedback: the Supabase store over the service-role client and the
 * course access rules read from each course's published tutors.json. Feedback is off (503 "not
 * kept") in anonymous mode or when PRIVATE_SUPABASE_SERVICE_ROLE_KEY is not set.
 */
import * as publicEnv from "$app/env/public";
import { courseAccessReader, feedbackApi, supabaseFeedbackStore, type FeedbackStore } from "@tutors/feedback/server";
import { serviceSupabase } from "#lib/server/supabase-service.ts";

let store: FeedbackStore | null | undefined;

function feedbackStore(): FeedbackStore | null {
  if (store !== undefined) return store;
  // The reader's one service-role client (it bypasses RLS and keeps no session); null without the key.
  const client = publicEnv.PUBLIC_ANON_MODE === "TRUE" ? null : serviceSupabase();
  store = client ? supabaseFeedbackStore(client) : null;
  return store;
}

/** One cache of course access rules for the server's lifetime, five minutes per course. */
const accessOf = courseAccessReader();

/** The feedback API for one request, reading courses with the request's fetch. */
export function feedback(fetchFn: typeof fetch) {
  return feedbackApi({ store: feedbackStore(), accessOf: (courseId) => accessOf(courseId, (url) => fetchFn(url)) });
}
