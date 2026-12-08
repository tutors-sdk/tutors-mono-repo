import { json, type RequestHandler } from "@sveltejs/kit";
import log from "@tutors/logger";
import { personalDataFileName } from "@tutors/domain/privacy";
import { personalRecords, serverNow } from "@tutors/store-supabase/server";
import { requireDb, requireUser } from "../../../lib/server/api/http.ts";

/**
 * GET /api/privacy: the signed-in learner's own records as a JSON download (Rules 0837, 0838). The login
 * comes from the session, never from the request, so nobody can ask for another learner's rows. 401
 * signed out, 503 when the server keeps no database or a table cannot be read.
 */
export const GET: RequestHandler = async ({ locals }) => {
  const user = await requireUser(locals);
  const db = requireDb();
  try {
    const tables = await personalRecords(db, user.login);
    const body = { github_login: user.login, exported_at: serverNow().toISOString(), tables };
    return json(body, { headers: { "content-disposition": `attachment; filename="${personalDataFileName(user.login)}"`, "cache-control": "no-store" } });
  } catch (error) {
    log.error("Learner data download failed", { login: user.login, error });
    return json({ message: "Your data could not be gathered. Try again, or ask your institution for a copy." }, { status: 503 });
  }
};
