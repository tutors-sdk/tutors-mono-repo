import { error, type RequestEvent } from "@sveltejs/kit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RateLimiter } from "./rate-limit.ts";
import { serviceClient } from "./service-client.ts";

export interface SessionUser {
  login: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

type Locals = RequestEvent["locals"];

export async function sessionUser(locals: Locals): Promise<SessionUser | null> {
  return locals.actor ?? null;
}

export async function requireUser(locals: Locals): Promise<SessionUser> {
  const user = await sessionUser(locals);
  if (!user) error(401, "Sign in to save your progress");
  return user;
}

export function requireDb(): SupabaseClient {
  const db = serviceClient();
  if (!db) error(503, "Saving is not configured on this server");
  return db;
}

/** The request's body as UTF-8 text, refused with 413 once its declared length or the bytes read pass `maxBytes`. */
async function readText(request: Request, maxBytes: number): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) error(413, "Request body too large");
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      error(413, "Request body too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) error(415, "Expected application/json");
  const text = await readText(request, maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    error(400, "Malformed JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) error(400, "Expected a JSON object");
  return body as Record<string, unknown>;
}

export function valid<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) error(400, message);
  return value;
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Counts the request against `limiter`, and refuses it with 429 once this minute's share is used. */
export function requireTurn(limiter: RateLimiter, key: string): void {
  const turn = limiter.take(key);
  if (!turn.allowed) error(429, `Too many requests; try again in ${turn.retryAfterSeconds} seconds`);
}
