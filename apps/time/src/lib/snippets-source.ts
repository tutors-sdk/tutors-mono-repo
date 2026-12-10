import { readerSignInUrl, readerUrl } from "#lib/time-source.ts";

/** A snippet a student shared with the course, as the reader's GET /api/gists returns it. */
export interface SnippetRow {
  id: string;
  created_at: string;
  expires_at: string;
  student_id: string;
  student_name: string | null;
  filename: string | null;
  content: string;
  title: string | null;
  lo_route: string | null;
  lo_title: string | null;
  avatar_url?: string | null;
}

export type SnippetsResult =
  | { kind: "rows"; rows: SnippetRow[] }
  | { kind: "signed-out"; signInUrl: string }
  | { kind: "not-educator" }
  | { kind: "error"; message: string };

/** Reads the course's snippets from the reader with its session cookie; only the course's educators get rows. */
export async function readSnippets(courseId: string, fetcher: typeof fetch = fetch): Promise<SnippetsResult> {
  let response: Response;
  try {
    response = await fetcher(`${readerUrl()}/api/gists?courseId=${encodeURIComponent(courseId)}`, { credentials: "include" });
  } catch {
    return { kind: "error", message: "Could not reach Tutors to read snippets" };
  }
  if (response.status === 401) return { kind: "signed-out", signInUrl: readerSignInUrl() };
  if (response.status === 403) return { kind: "not-educator" };
  if (!response.ok) return { kind: "error", message: "Could not read snippets" };
  return { kind: "rows", rows: (await response.json()) as SnippetRow[] };
}
