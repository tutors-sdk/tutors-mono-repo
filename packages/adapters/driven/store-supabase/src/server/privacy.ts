/**
 * A learner's own rows for the privacy download (reimagined from PR #152): every table that keys a row
 * by their GitHub login. Read with the service client after the route has taken the login from the
 * session, so no request can name another learner.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { StoreError } from "./learner-store.ts";

/** Each table holding a learner's rows, and the column that names the learner. */
const LEARNER_TABLES: Readonly<Record<string, string>> = {
  "tutors-connect-users": "github_id",
  "tutors-connect-profiles": "tutorId",
  "tutors-connect-latest": "student_id",
  learning_records: "student_id",
  calendar: "studentid",
  tutors_bookmarks: "login"
};

/** The learner's rows in every table above, by table name. Throws StoreError when a table cannot be read. */
export async function personalRecords(db: SupabaseClient, login: string): Promise<Record<string, unknown[]>> {
  const tables = await Promise.all(
    Object.entries(LEARNER_TABLES).map(async ([table, column]) => {
      const { data, error } = await db.from(table).select("*").eq(column, login);
      if (error) throw new StoreError(`${table} read: ${error.message ?? "unknown error"}`);
      return [table, (data as unknown[] | null) ?? []] as const;
    })
  );
  return Object.fromEntries(tables);
}
