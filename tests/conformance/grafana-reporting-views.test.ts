import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, legacyDatabase, repoMigrations } from "../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../tools/scripts/checks/lib/repo.ts";

const SQL = "operate/observability/grafana/sql";
let db: PGlite;

describe("Grafana's reporting views, on the schema the migrations build", () => {
  beforeAll(async () => {
    db = await legacyDatabase();
    await applyMigrations(db, repoMigrations());
    await db.exec(readText(`${SQL}/reporting_views.sql`));
    await db.exec(readText(`${SQL}/grafana_reader.sql`));
    // One page view and two heartbeats: three 30-second blocks on the day.
    await db.exec(`
      SELECT record_page_view('cs101', 'alice', '/lab/cs101/lab-1', 'lab', '2026-12-01');
      SELECT record_heartbeat('cs101', 'alice', '/lab/cs101/lab-1', '2026-12-01');
      SELECT record_heartbeat('cs101', 'alice', '/lab/cs101/lab-1', '2026-12-01');
    `);
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it("applies both files again without an error", async () => {
    await db.exec(readText(`${SQL}/reporting_views.sql`));
    await db.exec(readText(`${SQL}/grafana_reader.sql`));
    const { rows } = await db.query("SELECT count(*)::int AS views FROM pg_views WHERE schemaname = 'tutors_reporting'");
    expect(rows).toEqual([{ views: 5 }]);
  });

  it("reports active time in seconds, 30 for each block the reader records", async () => {
    const { rows } = await db.query("SELECT course_id, active_students::int, seconds_active::int, page_loads::int FROM tutors_reporting.v_daily_engagement");
    expect(rows).toEqual([{ course_id: "cs101", active_students: 1, seconds_active: 90, page_loads: 1 }]);
    const course = await db.query("SELECT seconds_active::int FROM tutors_reporting.v_course_activity");
    expect(course.rows).toEqual([{ seconds_active: 90 }]);
  });

  it("lets grafana_reader read every view and none of the tables under them", async () => {
    await db.exec("SET ROLE grafana_reader");
    try {
      for (const view of ["v_daily_engagement", "v_lo_time", "v_student_activity", "v_course_activity", "v_errors"]) {
        await db.query(`SELECT * FROM tutors_reporting.${view}`);
      }
      for (const table of ["learning_records", "calendar", '"tutors-connect-users"', "app_errors"]) {
        await expect(db.query(`SELECT * FROM public.${table}`)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});
