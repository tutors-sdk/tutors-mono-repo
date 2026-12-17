// copyFolder and compressFolderToZip carry a SCORM package: the export copies the built site
// into a staging folder (skipping what the filter rejects) and zips that folder with its
// structure intact, imsmanifest.xml at the root. These pin what each promises its callers.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compressFolderToZip, copyFolder, zipEntryNames } from "../../../src/course/generator/src/utils/file-utils.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "tutors-file-utils-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function write(path: string, content: string) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

describe("copyFolder", () => {
  it("replaces the destination, so nothing from an earlier copy is left behind", () => {
    write(join(root, "site", "index.html"), "new");
    write(join(root, "out", "stale.html"), "from the last build");

    copyFolder(join(root, "site"), join(root, "out"));

    expect(readFileSync(join(root, "out", "index.html"), "utf8")).toBe("new");
    expect(existsSync(join(root, "out", "stale.html"))).toBe(false);
  });

  it("skips a whole subtree when the filter rejects its directory", () => {
    write(join(root, "site", "index.html"), "page");
    write(join(root, "site", "private", "notes.md"), "not for the package");

    copyFolder(join(root, "site"), join(root, "out"), (source) => !source.endsWith("private"));

    expect(existsSync(join(root, "out", "index.html"))).toBe(true);
    expect(existsSync(join(root, "out", "private"))).toBe(false);
  });

  it("copies a single file, creating the folders above its destination", () => {
    write(join(root, "course.md"), "# a course");

    copyFolder(join(root, "course.md"), join(root, "a", "b", "course.md"));

    expect(readFileSync(join(root, "a", "b", "course.md"), "utf8")).toBe("# a course");
  });

  it("reports and rethrows when the source is missing", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    expect(() => copyFolder(join(root, "nowhere"), join(root, "out"))).toThrow();
    expect(String(stderr.mock.calls[0][0])).toContain(`Error copying folder from ${join(root, "nowhere")}`);
  });
});

describe("compressFolderToZip", () => {
  it("keeps the folder's structure, its contents at the archive root, and resolves once the file is complete", async () => {
    write(join(root, "package", "imsmanifest.xml"), "<manifest/>");
    write(join(root, "package", "content", "index.html"), "<p>hi</p>");
    const zip = join(root, "dist", "course-scorm.zip");

    await compressFolderToZip(join(root, "package"), zip);

    expect(zipEntryNames(zip)).toEqual(expect.arrayContaining(["imsmanifest.xml", "content/index.html"]));
    expect(zipEntryNames(zip)?.some((name) => name.startsWith("package/"))).toBe(false);
  });

  it("rejects when the zip cannot be written", async () => {
    write(join(root, "package", "imsmanifest.xml"), "<manifest/>");
    const zip = join(root, "dist", "course-scorm.zip");
    mkdirSync(zip, { recursive: true }); // a folder where the file should go

    await expect(compressFolderToZip(join(root, "package"), zip)).rejects.toThrow();
  });

  it("rejects when the path to compress is a file, not a folder", async () => {
    write(join(root, "imsmanifest.xml"), "<manifest/>");

    await expect(compressFolderToZip(join(root, "imsmanifest.xml"), join(root, "dist", "x.zip"))).rejects.toThrow(/ENOTDIR/);
  });
});
