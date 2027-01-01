import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as env from "$app/env/private";
import * as publicEnv from "$app/env/public";
import log, { withRequestId, withTimeout } from "@tutors/logger";

let client: SupabaseClient | null | undefined;

/**
 * The one place server code builds a database client (Rules 0108, 0109). It uses the service_role key, which bypasses
 * Row-Level Security, so every caller checks the actor first. Null when it is not configured; routes answer 503.
 */
export function serviceClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = publicEnv.PUBLIC_SUPABASE_URL?.trim();
  const key = env.PRIVATE_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key || publicEnv.PUBLIC_ANON_MODE?.trim().toUpperCase() === "TRUE") {
    log.warn("Server-side Supabase is not configured (PUBLIC_SUPABASE_URL / PRIVATE_SUPABASE_SERVICE_ROLE_KEY missing); /api routes answer 503");
    client = null;
    return client;
  }
  if (key === publicEnv.PUBLIC_SUPABASE_ANON_KEY?.trim()) {
    log.error("PRIVATE_SUPABASE_SERVICE_ROLE_KEY is the anon key; /api routes answer 503 until the service_role key is set");
    client = null;
    return client;
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: withTimeout(withRequestId()) }
  });
  return client;
}
