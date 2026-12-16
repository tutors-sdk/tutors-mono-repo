import type { requireDb } from "./http.ts";
import log from "@tutors/logger";

/** The service-role client the routes hand in (http.ts requireDb). */
type Db = ReturnType<typeof requireDb>;

/**
 * Snippets students share with a course (issue #155). The body lives in `course_gists` for 48 hours;
 * the table is closed to the anon role, so only the reader's server reads and writes it.
 */

export const SNIPPET_TTL_MS = 48 * 60 * 60 * 1000;
export const SNIPPETS_PER_HOUR = 3;
export const MAX_SNIPPET_BYTES = 400 * 1000;

export interface NewSnippet {
  courseId: string;
  login: string;
  name: string | null;
  filename: string;
  content: string;
  title: string | null;
  loRoute: string | null;
  loTitle: string | null;
}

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

/** How many snippets this student shared with this course in the last hour; null when it cannot be read. */
export async function recentSnippetCount(db: Db, login: string, courseId: string, now: number): Promise<number | null> {
  const since = new Date(now - 60 * 60 * 1000).toISOString();
  const { count, error } = await db
    .from("course_gists")
    .select("id", { count: "exact", head: true })
    .eq("student_id", login)
    .eq("course_id", courseId)
    .gte("created_at", since);
  if (error) {
    log.error("Could not count recent snippets", { courseId, error });
    return null;
  }
  return count ?? 0;
}

/** Stores a snippet for 48 hours; returns its id and expiry, or null when the write failed. */
export async function saveSnippet(db: Db, snippet: NewSnippet, now: number): Promise<{ id: string; expiresAt: string } | null> {
  const expiresAt = new Date(now + SNIPPET_TTL_MS).toISOString();
  const { data, error } = await db
    .from("course_gists")
    .insert({
      course_id: snippet.courseId,
      student_id: snippet.login,
      student_name: snippet.name,
      filename: snippet.filename,
      content: snippet.content,
      title: snippet.title,
      lo_route: snippet.loRoute,
      lo_title: snippet.loTitle,
      expires_at: expiresAt
    })
    .select("id")
    .single();
  if (error || !data) {
    log.error("Could not save a snippet", { courseId: snippet.courseId, error });
    return null;
  }
  return { id: (data as { id: string }).id, expiresAt };
}

/** The course's unexpired snippets, newest first, with each student's avatar; null when they cannot be read. */
export async function readSnippets(db: Db, courseId: string, now: number): Promise<SnippetRow[] | null> {
  const { data, error } = await db
    .from("course_gists")
    .select("id, created_at, expires_at, student_id, student_name, filename, content, title, lo_route, lo_title")
    .eq("course_id", courseId)
    .gt("expires_at", new Date(now).toISOString())
    .order("created_at", { ascending: false });
  if (error) {
    log.error("Could not read snippets", { courseId, error });
    return null;
  }
  const rows = (data ?? []) as SnippetRow[];
  const logins = [...new Set(rows.map((row) => row.student_id))];
  if (logins.length === 0) return rows;
  const { data: users } = await db.from("tutors-connect-users").select("github_id, avatar_url").in("github_id", logins);
  const avatars = new Map<string, string | null>();
  for (const user of (users ?? []) as { github_id?: string; avatar_url?: string | null }[]) {
    if (user.github_id) avatars.set(user.github_id, user.avatar_url ?? null);
  }
  return rows.map((row) => ({ ...row, avatar_url: avatars.get(row.student_id) ?? null }));
}
