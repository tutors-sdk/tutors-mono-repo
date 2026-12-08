/**
 * What a whiteboard save keeps (Rules 0653, 0654). Excalidraw keeps an image's bytes in a file map
 * apart from the image element that shows it, so a save that sends only elements loses every image.
 * These rules decide which files go with a scene; the store merges them with the files already kept.
 */

/** The largest scene a save writes, measured as the JSON of its elements and files. Excalidraw caps one image at 2 MiB. */
export const MAX_WHITEBOARD_SCENE_BYTES = 4 * 1024 * 1024;

/** Excalidraw's BinaryFileData: an image's bytes, kept under its id. */
export type SceneFile = { id: string; mimeType: string; dataURL: string };
export type SceneFiles = Record<string, SceneFile>;
type SceneElement = { id: string; fileId?: string | null };

/** What a save may write: the scene's elements and the files they reference, or why nothing is written. */
export type SceneToSave = { kind: "save"; elements: SceneElement[]; files: SceneFiles } | { kind: "malformed" } | { kind: "too-large" };

function isElement(value: unknown): value is SceneElement {
  return typeof value === "object" && value !== null && typeof (value as SceneElement).id === "string";
}

/** A well-formed file entry: its id matches its key, and it carries a mime type and a data: URL. */
export function isSceneFile(id: string, value: unknown): value is SceneFile {
  const file = value as SceneFile;
  return typeof value === "object" && value !== null && file.id === id && typeof file.mimeType === "string" && typeof file.dataURL === "string" && file.dataURL.startsWith("data:");
}

/** The well-formed entries of a stored or remembered file map; anything else is left behind. */
export function wellFormedFiles(files: unknown): SceneFiles {
  if (typeof files !== "object" || files === null) return {};
  return Object.fromEntries(Object.entries(files).filter(([id, file]) => isSceneFile(id, file))) as SceneFiles;
}

/** UTF-8 length of a string, without TextEncoder, so the domain needs no runtime. */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * The scene a save writes: every image file the elements reference, taken from the files sent, then
 * from `known` (the files the editor was opened with). A malformed element list or a malformed sent
 * file writes nothing; nor does a scene over MAX_WHITEBOARD_SCENE_BYTES.
 */
export function sceneToSave(elements: unknown, sent: unknown, known: unknown = {}): SceneToSave {
  if (!Array.isArray(elements) || !elements.every(isElement)) return { kind: "malformed" };
  const sentFiles = typeof sent === "object" && sent !== null ? sent : {};
  if (Object.entries(sentFiles).some(([id, file]) => !isSceneFile(id, file))) return { kind: "malformed" };
  const available: SceneFiles = { ...wellFormedFiles(known), ...(sentFiles as SceneFiles) };
  const files: SceneFiles = {};
  for (const element of elements) {
    if (element.fileId && available[element.fileId]) files[element.fileId] = available[element.fileId];
  }
  if (utf8Bytes(JSON.stringify({ elements, files })) > MAX_WHITEBOARD_SCENE_BYTES) return { kind: "too-large" };
  return { kind: "save", elements, files };
}
