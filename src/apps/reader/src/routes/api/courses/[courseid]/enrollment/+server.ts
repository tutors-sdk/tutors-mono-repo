/**
 * GET /api/courses/:courseid/enrollment: a draft enrollment.yaml for a course, downloaded from the
 * educator control button. requireEducator (educator.ts) checks the signed-in actor is an educator in the
 * course's published tutors.json (401, 400, 403, or 502 when it cannot be read). Reads the calendar and
 * tutors-connect-users tables with the server-only service_role client (supabase-service.ts), because the
 * anon key cannot read personal rows once the anon-access revocation has run; returns 503 without that key
 * and 502 when a query fails. Writes nothing.
 */
import { error } from "@sveltejs/kit";
import { z } from "zod";
import log from "@tutors/logger";
import { requireEducator } from "#lib/server/educator.ts";
import { serviceSupabase } from "#lib/server/supabase-service.ts";
import type { RequestHandler } from "./$types";

const enrollmentSchema = z
  .object({
    educators: z.array(z.string()).default([]),
    whitelist: z.array(z.string()).default([]),
    students: z.array(z.object({ name: z.string(), id: z.string() }).passthrough()).default([])
  })
  .passthrough();

export const GET: RequestHandler = async ({ locals, params, fetch }) => {
  const courseId = params.courseid;
  const { enrollment: publishedEnrollment } = await requireEducator({ locals, courseId, fetch, action: "export enrollment" });
  const parsed = enrollmentSchema.safeParse(publishedEnrollment);
  if (!parsed.success) error(502, "The published enrollment is invalid.");
  const enrollment = parsed.data;
  const supabase = serviceSupabase();
  if (!supabase) error(503, "Course activity is unavailable.");

  const educators = new Set(enrollment.educators.map((login) => login.toLowerCase()));
  const visitors = new Map<string, string>();
  // Read every page: a class accumulates many calendar rows per student over a term.
  for (let offset = 0; ;) {
    const { data, error: dbError } = await supabase
      .from("calendar")
      .select("studentid")
      .eq("courseid", courseId)
      .order("studentid")
      .order("id")
      .range(offset, offset + 499);
    if (dbError) {
      log.error("Enrollment export could not load activity", { courseId, error: dbError });
      error(502, "Could not load course activity.");
    }
    if (!data?.length) break;
    for (const row of data) {
      const login = row.studentid?.trim();
      if (login && !educators.has(login.toLowerCase())) visitors.set(login.toLowerCase(), login);
    }
    offset += data.length;
  }

  const logins = [...visitors.values()].sort((a, b) => a.localeCompare(b));
  const names = new Map<string, string>();
  for (let offset = 0; offset < logins.length; offset += 100) {
    const { data, error: dbError } = await supabase
      .from("tutors-connect-users")
      .select("github_id, full_name")
      .in("github_id", logins.slice(offset, offset + 100));
    if (dbError) {
      log.error("Enrollment export could not load names", { courseId, error: dbError });
      error(502, "Could not load student names.");
    }
    for (const row of data ?? []) {
      if (row.full_name?.trim()) names.set(row.github_id.toLowerCase(), row.full_name.trim());
    }
  }

  const whitelist = [...enrollment.whitelist];
  const allowed = new Set(whitelist.map((login) => login.toLowerCase()));
  const students = [...enrollment.students];
  const named = new Set(students.map((student) => student.id.toLowerCase()));
  for (const login of logins) {
    const key = login.toLowerCase();
    if (!allowed.has(key)) {
      whitelist.push(login);
      allowed.add(key);
    }
    if (!named.has(key)) {
      students.push({ name: names.get(key) ?? login, id: login });
      named.add(key);
    }
  }

  // JSON-quoted scalars and flow objects are valid YAML and keep names from introducing YAML syntax.
  const yaml =
    [
      "# Draft enrollment: includes recorded course visitors, who may not be enrolled students.",
      "# Review before publishing; names come from GitHub profiles. Existing entries are preserved.",
      ...Object.entries({ ...enrollment, whitelist, students }).map(([key, value]) =>
        Array.isArray(value) && value.length
          ? `${JSON.stringify(key)}:\n${value.map((entry) => `  - ${JSON.stringify(entry)}`).join("\n")}`
          : `${JSON.stringify(key)}: ${JSON.stringify(value)}`
      )
    ].join("\n") + "\n";

  return new Response(yaml, {
    headers: {
      "Content-Type": "application/yaml; charset=utf-8",
      "Content-Disposition": 'attachment; filename="enrollment.yaml"',
      "Cache-Control": "private, no-store"
    }
  });
};
