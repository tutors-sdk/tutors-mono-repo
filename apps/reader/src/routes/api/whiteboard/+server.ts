import { json, error, type RequestHandler } from "@sveltejs/kit";
import type { WhiteboardScene } from "@tutors/data-api";
import { noContent, readJson, requireDb, requireUser, sessionUser, valid } from "../../../lib/server/api/http.ts";
import { getWhiteboardScene, saveWhiteboardScene, whiteboardRoomId, WhiteboardSceneTooLarge } from "@tutors/store-supabase/server";
import * as check from "@tutors/domain/input";
import { MAX_WHITEBOARD_SCENE_BYTES, sceneToSave } from "@tutors/domain/whiteboard";

/** The largest request accepted: the 4 MiB scene limit, with room for the room fields around it. */
const MAX_WHITEBOARD_SAVE_BYTES = MAX_WHITEBOARD_SCENE_BYTES + 64 * 1024;

export const GET: RequestHandler = async ({ url, locals }) => {
  const courseId = valid(check.courseId(url.searchParams.get("courseId")), "courseId is required");
  const route = valid(check.loRoute(url.searchParams.get("route")), "route is required");
  const shared = url.searchParams.get("shared") === "true";
  let owner: string | null = null;
  if (!shared) {
    const user = await sessionUser(locals);
    if (!user) error(401, "Sign in to open your personal whiteboard");
    owner = user.login;
  }
  const scene: WhiteboardScene | null = await getWhiteboardScene(requireDb(), whiteboardRoomId(courseId, route, owner));
  return json({ scene });
};

export const PUT: RequestHandler = async ({ request, locals }) => {
  const user = await requireUser(locals);
  const body = await readJson(request, MAX_WHITEBOARD_SAVE_BYTES);
  const courseId = valid(check.courseId(body.courseId), "courseId is required");
  const route = valid(check.loRoute(body.route), "route is required");
  // Rule 0654: a malformed or oversize scene writes nothing, so the last saved scene stays as it was.
  const scene = sceneToSave(body.elements, body.files ?? {});
  if (scene.kind === "malformed") error(400, "elements is a list of elements, and files a map of image files they reference");
  if (scene.kind === "too-large") error(413, "The scene is over the 4 MiB limit");
  const owner = body.shared === true ? null : user.login;
  try {
    await saveWhiteboardScene(requireDb(), whiteboardRoomId(courseId, route, owner), scene.elements, scene.files);
  } catch (e) {
    if (e instanceof WhiteboardSceneTooLarge) error(413, "The scene is over the 4 MiB limit");
    throw e;
  }
  return noContent();
};
