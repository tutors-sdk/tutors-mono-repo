import { describe, expect, it } from "vitest";
import { isSceneFile, MAX_WHITEBOARD_SCENE_BYTES, sceneToSave, utf8Bytes, wellFormedFiles } from "../../../packages/domain/src/whiteboard.ts";

const file = (id: string) => ({ id, mimeType: "image/png", dataURL: "data:image/png;base64,AAAA" });

describe("whiteboard scenes (Rules 0653, 0654)", () => {
  it("knows a well-formed image file by its id, mime type and data: URL", () => {
    expect(isSceneFile("a", file("a"))).toBe(true);
    expect(isSceneFile("b", file("a"))).toBe(false);
    expect(isSceneFile("a", { id: "a", mimeType: "image/png", dataURL: "https://x" })).toBe(false);
    expect(isSceneFile("a", { id: "a", dataURL: "data:x" })).toBe(false);
    expect(isSceneFile("a", null)).toBe(false);
  });

  it("keeps only the well-formed entries of a file map", () => {
    expect(wellFormedFiles({ a: file("a"), b: { id: "b" } })).toEqual({ a: file("a") });
    expect(wellFormedFiles(null)).toEqual({});
    expect(wellFormedFiles("files")).toEqual({});
  });

  it("saves the files the elements reference, sent first, then known", () => {
    const elements = [{ id: "s" }, { id: "i1", fileId: "a" }, { id: "i2", fileId: "b" }, { id: "i3", fileId: "gone" }];
    const sent = { a: file("a") };
    const known = { b: file("b"), c: file("c"), bad: { id: "x" } };
    expect(sceneToSave(elements, sent, known)).toEqual({ kind: "save", elements, files: { a: file("a"), b: file("b") } });
    expect(sceneToSave(elements, null)).toEqual({ kind: "save", elements, files: {} });
  });

  it("refuses malformed elements or a malformed sent file", () => {
    expect(sceneToSave("x", {})).toEqual({ kind: "malformed" });
    expect(sceneToSave([{ notAnId: 1 }], {})).toEqual({ kind: "malformed" });
    expect(sceneToSave([{ id: "i", fileId: "a" }], { a: { id: "a" } })).toEqual({ kind: "malformed" });
  });

  it("refuses a scene over 4 MiB", () => {
    const big = { id: "a", mimeType: "image/png", dataURL: `data:${"A".repeat(MAX_WHITEBOARD_SCENE_BYTES)}` };
    expect(sceneToSave([{ id: "i", fileId: "a" }], { a: big })).toEqual({ kind: "too-large" });
  });

  it("counts UTF-8 bytes", () => {
    expect(utf8Bytes("abc")).toBe(3);
    expect(utf8Bytes("é")).toBe(2);
    expect(utf8Bytes("€")).toBe(3);
    expect(utf8Bytes("😀")).toBe(4);
  });
});
