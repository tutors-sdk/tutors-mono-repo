import type { WhiteboardRoom, WhiteboardStore } from "@tutors/application/ports";
import { sceneToSave } from "@tutors/domain/whiteboard";

export const SAVED_STATUS = "Drawing changes saved";
export const FAILED_STATUS = "Changes could not be saved. Keep this whiteboard open and export your work.";
export const TOO_LARGE_STATUS = "This drawing is too large to save (the limit is 4 MiB). Remove an image or export your work.";

/**
 * Save a scene-changed message from the editor and return the status to show (Rules 0653, 0654).
 * The files sent are every image the elements reference, from the editor's file map and then from
 * the files the editor was opened with (`knownFiles`); the store keeps a stored file an element still
 * references, so an editor that never received an image's bytes (a peer in a shared room) does not
 * erase it. A malformed or oversize scene is not sent, so the last saved scene stays as it was.
 */
export async function saveWhiteboardScene(store: WhiteboardStore, room: WhiteboardRoom, scene: { elements: unknown; files?: unknown }, knownFiles: unknown = {}): Promise<string> {
  const toSave = sceneToSave(scene.elements, scene.files ?? {}, knownFiles);
  if (toSave.kind === "malformed") return FAILED_STATUS;
  if (toSave.kind === "too-large") return TOO_LARGE_STATUS;
  try {
    return (await store.save(room, toSave.elements, toSave.files)) ? SAVED_STATUS : FAILED_STATUS;
  } catch {
    return FAILED_STATUS;
  }
}
