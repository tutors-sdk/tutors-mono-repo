import type { requireDb } from "./http.ts";
import type { CourseProgress } from "@tutors/data-api";
import type { PublishedLo } from "./authorization.ts";
import { StoreError } from "./store.ts";
import { courseId as validCourseId } from "./validate.ts";

type SupabaseClient = ReturnType<typeof requireDb>;

/** The most courses one home page reports on; a profile past this lists its most recent first. */
export const MAX_HOME_COURSES = 50;

export interface VisitedLo {
  course_id: string;
  lo_id: string;
  date_last_accessed: string | null;
}

/** The course ids in a profile, most recently visited first, valid and without repeats. */
export function homeCourseIds(visits: unknown[]): string[] {
  const dated = visits
    .map((v) => v as { id?: unknown; lastVisit?: unknown })
    .map((v) => ({ id: validCourseId(v?.id), at: typeof v?.lastVisit === "string" ? v.lastVisit : "" }))
    .filter((v): v is { id: string; at: string } => v.id !== null)
    .sort((a, b) => b.at.localeCompare(a.at));
  return [...new Set(dated.map((v) => v.id))].slice(0, MAX_HOME_COURSES);
}

/** Match a published page or one of its published lab steps, never an arbitrary descendant. */
export function publishedOwner(los: PublishedLo[], loId: string): PublishedLo | undefined {
  return los.find((lo) => loId === lo.route || lo.steps?.includes(loId));
}

/** Rules 0076 and 0077: how many of the course's learning objects the records open, and where to continue. */
export function courseProgress(los: PublishedLo[], records: VisitedLo[]): CourseProgress {
  const opened = new Set<string>();
  let latest: { record: VisitedLo; lo: PublishedLo } | undefined;
  for (const record of records) {
    const lo = publishedOwner(los, record.lo_id);
    if (!lo) continue;
    opened.add(lo.route);
    if (!latest || (record.date_last_accessed ?? "") > (latest.record.date_last_accessed ?? "")) latest = { record, lo };
  }
  return {
    opened: opened.size,
    total: los.length,
    continueAt: latest ? { route: latest.record.lo_id, title: latest.lo.title } : null
  };
}

/** PostgREST answers at most this many rows per request (Supabase's default max-rows). */
export const RECORDS_PAGE = 1000;
/** A bound on one home page's reads: 100 pages. */
const MAX_RECORDS = 100 * RECORDS_PAGE;

/**
 * The signed-in student's learning records in the given courses, read page by page in a stable order
 * so that no record is dropped by the row cap or read twice.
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
    if (error) throw new StoreError(`learning_records read: ${error.message ?? "unknown error"}`);
    const page = (data as VisitedLo[] | null) ?? [];
    records.push(...page);
    if (page.length < RECORDS_PAGE) break;
  }
  return records;
}
