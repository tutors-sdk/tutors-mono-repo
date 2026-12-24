import { describe, expect, it } from "vitest";
import { shown } from "../../../tools/scripts/lib/shown.ts";

describe("shown", () => {
  it("shows what String shows for text, numbers, nothing, lists and objects with their own text", () => {
    for (const value of ["a", 3, true, null, undefined, ["a", 1], new URL("https://tutors.dev/x"), new Error("no"), Buffer.from("out")]) {
      expect(shown(value)).toBe(String(value));
    }
  });

  it("shows a plain object as its JSON", () => {
    expect(shown({ image: "reader", tag: 1 })).toBe('{"image":"reader","tag":1}');
  });
});
