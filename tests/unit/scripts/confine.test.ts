// tools/scripts/lib/confine.mjs: a path named on a repo script's command line is used only inside the folders that
// script may touch.
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { confinedPath, isInside } from "../../../tools/scripts/lib/confine.mjs";

const root = resolve(tmpdir(), "confine-root");

describe("isInside", () => {
  it("holds the folder itself and what is under it", () => {
    expect(isInside(root, root)).toBe(true);
    expect(isInside(join(root, "a", "b.json"), root)).toBe(true);
  });

  it("does not hold a sibling whose name starts with the folder's", () => {
    expect(isInside(`${root}-old`, root)).toBe(false);
    expect(isInside(resolve(root, ".."), root)).toBe(false);
  });

  it("holds everything under a folder that ends in a separator, such as /", () => {
    const top = resolve(sep);
    expect(isInside(join(top, "srv", "course"), top)).toBe(true);
    expect(isInside(top, top)).toBe(true);
  });
});

describe("confinedPath", () => {
  it("gives the absolute path of one inside a root", () => {
    expect(confinedPath(join(root, "work", "course"), [root])).toBe(join(root, "work", "course"));
    expect(confinedPath(root, [root])).toBe(root);
  });

  it("resolves a relative path against the working directory", () => {
    expect(confinedPath("reports/vitest.json", [process.cwd()])).toBe(resolve(process.cwd(), "reports/vitest.json"));
  });

  it("takes the first root that holds it", () => {
    const other = resolve(tmpdir(), "confine-other");
    expect(confinedPath(join(other, "x"), [root, other])).toBe(join(other, "x"));
  });

  it("refuses one that climbs out, or is elsewhere, naming the path and the roots", () => {
    expect(() => confinedPath(join(root, "..", "elsewhere"), [root])).toThrow(`${join(root, "..", "elsewhere")} is outside ${root}`);
    expect(() => confinedPath(`${root}-old`, [root])).toThrow(/is outside/);
    expect(() => confinedPath(join(root, "a"), [join(root, "b"), join(root, "c")])).toThrow(`is outside ${join(root, "b")} and ${join(root, "c")}`);
  });

  it("defaults to the working directory and the temporary folder", () => {
    expect(confinedPath("x")).toBe(resolve("x"));
    expect(confinedPath(join(tmpdir(), "y"))).toBe(join(tmpdir(), "y"));
    expect(() => confinedPath(resolve(process.cwd(), "..", "..", "..", "..", "..", "..", "..", "..", "z-outside"))).toThrow(/is outside/);
  });
});
