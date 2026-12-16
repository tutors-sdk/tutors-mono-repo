import { describe, expect, it } from "vitest";
import { importsAnonClient, scanBrowserCode, scanBrowserSource } from "../../tools/scripts/checks/browser-data-access.ts";

describe("browser code reaches personal data only through the data API", () => {
  it("allows public reads, error reports and the aggregate functions", () => {
    const source = `
      supabase.from("tutors-connect-courses").select("*");
      supabase.from("tutors_content_locks").select("id, locked");
      supabase.from("app_errors").insert(rows);
      supabase.rpc("get_student_count");
      supabase.rpc("realtime_watch", { p_topic: "tutors-all-course-access", p_watcher: "tab" });
    `;
    expect(scanBrowserSource("x.ts", source)).toEqual([]);
  });

  it("flags a personal table, a write to a public table and any other RPC", () => {
    const source = [
      'supabase.from("learning_records").select("*");',
      'supabase.from("tutors-connect-courses").upsert(row);',
      'supabase.from("tutors_content_locks")\n  .delete()',
      'supabase.rpc("increment_calendar", {});',
      'supabase.rpc("realtime_claim_live_publish", {});'
    ].join("\n");
    expect(scanBrowserSource("x.ts", source).map((f) => f.line)).toEqual([1, 2, 3, 5, 6]);
  });

  it("holds server code that imports the anon client to the browser's list, and only that server code", () => {
    expect(importsAnonClient('import { supabase } from "@tutors/community/utils/supabase-client";')).toBe(true);
    expect(importsAnonClient('import { getTutorsConnectRecentLos, supabase } from "../utils/supabase-client.ts";')).toBe(true);
    expect(importsAnonClient('import { type LiveBudgetTier } from "../utils/supabase-client.ts";')).toBe(false);
    expect(importsAnonClient('import { serviceSupabase } from "#lib/server/supabase-service.ts";')).toBe(false);
  });

  it("finds nothing in the repository's browser code", () => {
    expect(scanBrowserCode()).toEqual([]);
  });
});
