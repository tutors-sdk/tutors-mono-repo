/**
 * What the whiteboard sends to PUT /api/whiteboard on each editor change (Rules 0653, 0654). The
 * reader's server writes it in one statement (save_whiteboard_scene) that also keeps the files already
 * stored, so an editor that never received an image's bytes (a peer in a shared room) does not erase them.
 */
type SceneElement = { id: string; fileId?: string | null };
/** Excalidraw's BinaryFileData: an image's bytes, kept apart from the image element that shows it. */
type SceneFile = { id: string; mimeType: string; dataURL: string };
type SceneFiles = Record<string, SceneFile>;

/** The largest scene a save sends, measured as its JSON (the server checks the stored total too). Excalidraw caps one image at 2 MiB. */
export const MAX_WHITEBOARD_SCENE_BYTES = 4 * 1024 * 1024;

export const SAVED_STATUS = "Drawing changes saved";
export const FAILED_STATUS = "Changes could not be saved. Keep this whiteboard open and export your work.";
export const TOO_LARGE_STATUS = "This drawing is too large to save (the limit is 4 MiB). Remove an image or export your work.";

function isElement(value: unknown): value is SceneElement {
  return typeof value === "object" && value !== null && typeof (value as SceneElement).id === "string";
}

function isFile(id: string, value: unknown): value is SceneFile {
  const file = value as SceneFile;
  return typeof value === "object" && value !== null && file.id === id && typeof file.mimeType === "string" && typeof file.dataURL === "string" && file.dataURL.startsWith("data:");
}

/** The well-formed entries of a stored or remembered file map; anything else is left behind. */
function validFiles(files: unknown): SceneFiles {
  if (typeof files !== "object" || files === null) return {};
  return Object.fromEntries(Object.entries(files).filter(([id, file]) => isFile(id, file)));
}

/**
 * The elements and every image file they reference, taken from the editor's file map and then the files
 * the editor was opened with; or a status to show instead of saving, when the scene is malformed or
 * larger than MAX_WHITEBOARD_SCENE_BYTES.
 */
export function sceneToSave(scene: { elements: unknown; files?: unknown }, knownFiles: unknown = {}): { elements: SceneElement[]; files: SceneFiles } | { status: string } {
  const { elements, files } = scene;
  if (!Array.isArray(elements) || !elements.every(isElement)) return { status: FAILED_STATUS };
  const sent = typeof files === "object" && files !== null ? files : {};
  if (Object.entries(sent).some(([id, file]) => !isFile(id, file))) return { status: FAILED_STATUS };
  const available: SceneFiles = { ...validFiles(knownFiles), ...(sent as SceneFiles) };
  const referenced: SceneFiles = {};
  for (const element of elements) {
    if (element.fileId && available[element.fileId]) referenced[element.fileId] = available[element.fileId];
  }
  if (new TextEncoder().encode(JSON.stringify({ elements, files: referenced })).length > MAX_WHITEBOARD_SCENE_BYTES) return { status: TOO_LARGE_STATUS };
  return { elements, files: referenced };
}

/** The status line for the server's answer to a save: 413 when the stored scene would pass 4 MiB. */
export function saveStatusOf(response: Response | null): string {
  if (response?.ok) return SAVED_STATUS;
  return response?.status === 413 ? TOO_LARGE_STATUS : FAILED_STATUS;
}
