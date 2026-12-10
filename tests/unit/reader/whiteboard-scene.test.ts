import { beforeEach, describe, expect, it } from "vitest";
import { recorder } from "../../bdd/support/supabase-recorder";
import {
  FAILED_STATUS,
  MAX_WHITEBOARD_SCENE_BYTES,
  SAVED_STATUS,
  saveStatusOf,
  sceneToSave,
  TOO_LARGE_STATUS
} from "../../../packages/svelte/ui-components/src/learning-objects/content/whiteboard/whiteboard-scene";
import { getWhiteboardScene, saveWhiteboardScene, WhiteboardSceneTooLarge } from "../../../apps/reader/src/lib/server/api/store";
import { whiteboardElements, whiteboardFiles } from "../../../apps/reader/src/lib/server/api/validate";

type Db = Parameters<typeof saveWhiteboardScene>[0];
const db = recorder as unknown as Db;
const ROOM = "wb-course-topic-board-alice";
const file = (id: string, dataURL = `data:image/png;base64,${id}`) => ({ id, mimeType: "image/png", dataURL });
const image = (fileId: string) => ({ id: `image-${fileId}`, version: 1, type: "image", fileId });
const saves = () => recorder.rpcCalls.filter((call) => call.fn === "save_whiteboard_scene");
const stored = () => recorder.rows("whiteboard_scenes").find((row) => row.room_id === ROOM) as { elements: unknown[]; files: Record<string, unknown> } | undefined;

describe("sceneToSave (the browser's side of a whiteboard save)", () => {
  it("sends every referenced file, from the editor's map and then the files the editor opened with", () => {
    expect(sceneToSave({ elements: [image("a"), image("b")], files: { b: file("b"), c: file("c") } }, { a: file("a"), z: { id: "z" } })).toEqual({
      elements: [image("a"), image("b")],
      files: { a: file("a"), b: file("b") }
    });
  });

  it("reports failure for elements that are not an array of identified elements, or a malformed file", () => {
    expect(sceneToSave({ elements: "nope" })).toEqual({ status: FAILED_STATUS });
    expect(sceneToSave({ elements: [{ version: 1 }] })).toEqual({ status: FAILED_STATUS });
    expect(sceneToSave({ elements: [image("a")], files: { a: { ...file("a"), id: "b" } } })).toEqual({ status: FAILED_STATUS });
  });

  it("reports too large for a scene over the size limit", () => {
    const big = file("a", `data:image/png;base64,${"A".repeat(MAX_WHITEBOARD_SCENE_BYTES)}`);
    expect(sceneToSave({ elements: [image("a")], files: { a: big } })).toEqual({ status: TOO_LARGE_STATUS });
  });

  it("shows saved, too large on 413, and failed otherwise", () => {
    expect(saveStatusOf(new Response(null, { status: 204 }))).toBe(SAVED_STATUS);
    expect(saveStatusOf(new Response(null, { status: 413 }))).toBe(TOO_LARGE_STATUS);
    expect(saveStatusOf(new Response(null, { status: 503 }))).toBe(FAILED_STATUS);
    expect(saveStatusOf(null)).toBe(FAILED_STATUS);
  });
});

describe("the reader server's whiteboard save", () => {
  beforeEach(() => recorder.reset());

  it("round-trips the referenced files of a scene through the store", async () => {
    await saveWhiteboardScene(db, ROOM, [image("a")], { a: file("a") });
    expect(await getWhiteboardScene(db, ROOM)).toMatchObject({ elements: [image("a")], files: { a: file("a") } });
  });

  it("keeps a stored file the save omits, and drops files no element references", async () => {
    recorder.seed("whiteboard_scenes", [{ room_id: ROOM, elements: [image("a")], files: { a: file("a"), stale: file("stale") } }]);
    await saveWhiteboardScene(db, ROOM, [image("a"), image("b")], { b: file("b") });
    expect(stored()!.files).toEqual({ a: file("a"), b: file("b") });
  });

  it("saves in one database call and never reads the stored row first", async () => {
    await saveWhiteboardScene(db, ROOM, [image("b")], { b: file("b") });
    expect(saves()).toEqual([{ fn: "save_whiteboard_scene", args: { p_room_id: ROOM, p_elements: [image("b")], p_files: { b: file("b") } }, key: undefined }]);
    expect(recorder.tableCalls.filter((call) => call.table === "whiteboard_scenes")).toHaveLength(0);
  });

  it("throws too large, writing nothing, when the stored files the database merges in take the scene over the limit", async () => {
    const half = "A".repeat(MAX_WHITEBOARD_SCENE_BYTES / 2 + 1);
    const seeded = { room_id: ROOM, elements: [image("a")], files: { a: file("a", `data:image/png;base64,${half}`) } };
    recorder.seed("whiteboard_scenes", [structuredClone(seeded)]);
    await expect(saveWhiteboardScene(db, ROOM, [image("a"), image("b")], { b: file("b", `data:image/png;base64,${half}`) })).rejects.toBeInstanceOf(WhiteboardSceneTooLarge);
    expect(stored()).toEqual(seeded);
  });

  it("ignores a malformed stored file rather than writing it back", async () => {
    recorder.seed("whiteboard_scenes", [{ room_id: ROOM, elements: [], files: { a: { id: "a" } } }]);
    await saveWhiteboardScene(db, ROOM, [image("a")], {});
    expect(stored()!.files).toEqual({});
  });

  it("refuses malformed elements and files before writing", () => {
    expect(whiteboardElements("nope")).toBeNull();
    expect(whiteboardElements([{ version: 1 }])).toBeNull();
    expect(whiteboardElements([image("a")])).toEqual([image("a")]);
    expect(whiteboardFiles(undefined)).toEqual({});
    expect(whiteboardFiles([])).toBeNull();
    expect(whiteboardFiles({ a: { ...file("a"), id: "b" } })).toBeNull();
    expect(whiteboardFiles({ a: { id: "a", mimeType: "image/png", dataURL: "https://example.com/a.png" } })).toBeNull();
    expect(whiteboardFiles({ a: file("a") })).toEqual({ a: file("a") });
  });

  it("fails, writing nothing, when the database refuses the save", async () => {
    recorder.tableErrors.set("whiteboard_scenes", { message: "offline" });
    await expect(saveWhiteboardScene(db, ROOM, [image("a")], { a: file("a") })).rejects.toThrow(/offline/);
    expect(stored()).toBeUndefined();
  });
});
