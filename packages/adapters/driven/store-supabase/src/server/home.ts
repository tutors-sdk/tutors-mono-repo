/**
 * The home page's rows (Rules 0076-0079, 0150-0155, from PR #332): a learner's records in the courses
 * of their profile, and their bookmarks in tutors_bookmarks. Every function takes the service client
 * and a login the route has already verified.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Bookmark, VisitedLo } from "@tutors/domain/home";
import { serverNow as now } from "./clock.ts";
import { StoreError } from "./learner-store.ts";

type Row = { course_id: string; lo_route: string; title: string; lo_type: string; created_at: string };

function fail(what: string, error: { message?: string } | null): never {
  throw new StoreError(`${what}: ${error?.message ?? "unknown error"}`);
}

/** The reader's bookmarks, newest first. */
export async function listBookmarks(db: SupabaseClient, login: string): Promise<Bookmark[]> {
  const { data, error } = await db.from("tutors_bookmarks").select("course_id, lo_route, title, lo_type, created_at").eq("login", login).order("created_at", { ascending: false });
  if (error) fail("tutors_bookmarks read", error);
  return ((data as Row[] | null) ?? []).map((r) => ({ courseId: r.course_id, loRoute: r.lo_route, title: r.title, loType: r.lo_type, createdAt: r.created_at }));
}

/** Saves a bookmark; saving one the reader already has keeps its original date. */
export async function addBookmark(db: SupabaseClient, login: string, bookmark: { courseId: string; loRoute: string; title: string; loType: string }): Promise<void> {
  const { error } = await db
    .from("tutors_bookmarks")
    .upsert(
      { login, course_id: bookmark.courseId, lo_route: bookmark.loRoute, title: bookmark.title, lo_type: bookmark.loType, created_at: now().toISOString() },
      { onConflict: "login, course_id, lo_route", ignoreDuplicates: true }
    );
  if (error) fail("tutors_bookmarks upsert", error);
}

export async function removeBookmark(db: SupabaseClient, login: string, courseId: string, loRoute: string): Promise<void> {
  const { error } = await db.from("tutors_bookmarks").delete().eq("login", login).eq("course_id", courseId).eq("lo_route", loRoute);
  if (error) fail("tutors_bookmarks delete", error);
}

/** PostgREST answers at most this many rows per request (Supabase's default max-rows). */
export const RECORDS_PAGE = 1000;
/** A bound on one home page's reads: 100 pages. */
const MAX_RECORDS = 100 * RECORDS_PAGE;

/**
 * The learner's records in the given courses, read page by page in a stable order so that no record
 * is dropped by the row cap or read twice.
 */
export async function learningRecordsIn(db: SupabaseClient, login: string, courseIds: string[]): Promise<VisitedLo[]> {
  if (courseIds.length === 0) return [];
  const records: VisitedLo[] = [];
  for (let from = 0; from < MAX_RECORDS; from += RECORDS_PAGE) {
    const { data, error } = await db
      .from("learning_records")
      .select("course_id, lo_id, date_last_accessed")
      .eq("student_id", login)
      .in("course_id", courseIds)
      .order("course_id", { ascending: true })
      .order("lo_id", { ascending: true })
      .range(from, from + RECORDS_PAGE - 1);
    if (error) fail("learning_records read", error);
    const page = (data as VisitedLo[] | null) ?? [];
    records.push(...page);
    if (page.length < RECORDS_PAGE) break;
  }
  return records;
}
