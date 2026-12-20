// A course's PDF zip takes one path per talk. A Marp talk has no PDF, so its path is the talk's folder, and a talk
// whose PDF is gone has a path to nothing. The zip has always listed the first as an empty folder and left the
// second out; the reference course has both, and the generator differential builds it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { compressToZip, zipEntryNames } from "../../../src/course/generator/src/utils/file-utils.ts";

describe("compressToZip over talks that have no PDF", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "tutors-pdf-zip-"));
    writeFileSync(join(root, "intro.pdf"), "the intro talk");
    mkdirSync(join(root, "talk-marp"));
    writeFileSync(join(root, "talk-marp", "talk.md"), "# a Marp talk");
    writeFileSync(join(root, "review.pdf"), "the review talk");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("lists a talk's folder as an empty folder and leaves a missing PDF out, in talk order", async () => {
    const zip = join(root, "json", "course-complete-pdfs.zip");
    await compressToZip([join(root, "intro.pdf"), join(root, "talk-marp"), join(root, "gone.pdf"), join(root, "review.pdf")], zip);
    expect(zipEntryNames(zip)).toEqual(["00-intro.pdf", "01-talk-marp/", "03-review.pdf"]);
  });
});
