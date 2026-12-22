import { json, error, type RequestHandler } from "@sveltejs/kit";
import type { WhiteboardScene } from "@tutors/data-api";
import { noContent, readJson, requireDb, requireUser, sessionUser, valid } from "../../../lib/server/api/http.ts";
import { getWhiteboardScene, saveWhiteboardScene, whiteboardRoomId, WhiteboardSceneTooLarge } from "../../../lib/server/api/store.ts";
import * as check from "../../../lib/server/api/validate.ts";
import { admitted } from "../../../lib/server/api/access.ts";
import type { SessionUser } from "../../../lib/server/api/http.ts";
import { MAX_PERSONAL_WHITEBOARDS, personalWhiteboardAllowed } from "../../../lib/server/api/store.ts";

/** The largest whiteboard save accepted: the editor's 4 MiB scene limit (Rule 0654), plus the room. Excalidraw caps one image at 2 MiB. */
const MAX_WHITEBOARD_SAVE_BYTES = 4 * 1024 * 1024 + 4 * 1024;

/**
 * A shared board belongs to a published course and is open to whoever that course lets in: anyone for an
 * open course, its educators and whitelisted students for one that needs sign-in (admits, Rules 0893, 0894).
 */
async function requireSharedBoard(courseId: string, user: SessionUser | null): Promise<void> {
  const allowed = await admitted(user, courseId);
  if (allowed === null) error(404, "No published course has this id");
  if (!allowed) error(user ? 403 : 401, "This course's whiteboards are open to its enrolled students");
}

/**
 * Whether a save may go ahead: any board, shared or personal, only for a published course that admits the user
 * (Rules 0893, 0917), and a personal board the user does not yet hold only below the limit (Rule 0918).
 */
async function requireBoardSave(courseId: string, user: SessionUser, body: Record<string, unknown>): Promise<void> {
  await requireSharedBoard(courseId, user);
  const route = check.loRoute(body.route);
  if (body.shared === true || !route) return;
  if (!(await personalWhiteboardAllowed(requireDb(), whiteboardRoomId(courseId, route, user.login), user.login))) {
    error(409, `You already have ${MAX_PERSONAL_WHITEBOARDS} personal whiteboards; this one was not saved`);
  }
}

export const GET: RequestHandler = async ({ url, locals }) => {
  const courseId = valid(check.courseId(url.searchParams.get("courseId")), "courseId is required");
  const route = valid(check.loRoute(url.searchParams.get("route")), "route is required");
  const shared = url.searchParams.get("shared") === "true";
  let owner: string | null = null;
  if (!shared) {
    const user = await sessionUser(locals);
    if (!user) error(401, "Sign in to open your personal whiteboard");
    owner = user.login;
  } else {
    await requireSharedBoard(courseId, await sessionUser(locals));
  }
  const scene: WhiteboardScene | null = await getWhiteboardScene(requireDb(), whiteboardRoomId(courseId, route, owner));
  return json({ scene });
};

export const PUT: RequestHandler = async ({ request, locals }) => {
  const user = await requireUser(locals);
  const body = await readJson(request, MAX_WHITEBOARD_SAVE_BYTES);
  const courseId = valid(check.courseId(body.courseId), "courseId is required");
  await requireBoardSave(courseId, user, body);
  const route = valid(check.loRoute(body.route), "route is required");
  const elements = valid(check.whiteboardElements(body.elements), "elements is a list of elements with ids");
  const files = valid(check.whiteboardFiles(body.files), "files maps each id to an image with a mimeType and a data: URL");
  const owner = body.shared === true ? null : user.login;
  try {
    await saveWhiteboardScene(requireDb(), whiteboardRoomId(courseId, route, owner), elements, files);
  } catch (e) {
    if (e instanceof WhiteboardSceneTooLarge) error(413, "This drawing is too large to save");
    throw e;
  }
  return noContent();
};
