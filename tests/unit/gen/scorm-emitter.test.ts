import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { generateScormCourse } from "../../../src/course/generator/src/scorm/emitter.ts";
import { CONTENT_FOLDER, PAGE_FILE, RUNTIME_FILE, WRAPPER_FILE } from "../../../src/course/generator/src/scorm/runtime.ts";
import { SCORM_CONTENT_FOLDER } from "../../../src/course/generator/src/scorm/package.ts";
import { unzip } from "../../../src/course/generator/src/scorm/zip.ts";
import type { Course } from "../../../src/course/model/src/types/learning-objects.ts";

const course = { title: "Smoke Course", courseId: "smoke", id: "smoke" } as Course;

function page(body: string): string {
  return `<!DOCTYPE html><html><head><title>${body}</title></head><body><h1>${body}</h1></body></html>`;
}

function write(file: string, contents: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

describe("generateScormCourse", () => {
  let scratch = "";
  let entries: Record<string, string> = {};

  const text = (name: string) => entries[name] ?? "";

  beforeAll(async () => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-emit-"));
    const site = path.join(scratch, "html");

    write(path.join(site, "index.html"), page("Home"));
    // Wall pages sit at the site root beside index.html and index content rather than being it.
    write(path.join(site, "talk.html"), page("Talks"));
    write(path.join(site, "lab.html"), page("Labs"));
    write(path.join(site, "topic-01", "index.html"), page("Topic One"));
    write(path.join(site, "topic-01", "talk-01", "index.html"), page("Talk One"));
    write(path.join(site, "topic-01", "scorm-quiz", "index.html"), page("Vendor Quiz"));
    // A third party's SCO, framed by the page above; it has its own run-time.
    write(path.join(site, "topic-01", "scorm-quiz", SCORM_CONTENT_FOLDER, "index.html"), page("Vendor content"));
    write(path.join(site, "style.css"), "body {}");
    // Template working directory, written by the generator; build scaffolding, not content.
    write(path.join(site, "vento", "main.vto"), "{{ title }}");

    const zip = await generateScormCourse(course, site, scratch, { version: "1.2" });
    const decoder = new TextDecoder();
    entries = Object.fromEntries(Object.entries(unzip(new Uint8Array(fs.readFileSync(zip)))).map(([name, data]) => [name, decoder.decode(data)]));
  });

  afterAll(() => {
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  it("names the zip after the course and the profile", () => {
    expect(fs.existsSync(path.join(scratch, "smoke-scorm12.zip"))).toBe(true);
  });

  it("packages the SCORM shell at the root and the site beneath it", () => {
    expect(Object.keys(entries)).toEqual(expect.arrayContaining(["imsmanifest.xml", WRAPPER_FILE, RUNTIME_FILE, PAGE_FILE, `${CONTENT_FOLDER}/index.html`]));
  });

  it("declares every packaged file in the manifest", () => {
    Object.keys(entries)
      .filter((name) => name !== "imsmanifest.xml")
      .forEach((name) => expect(text("imsmanifest.xml")).toContain(`<file href="${name}" />`));
  });

  it("launches the wrapper rather than the course's own home page", () => {
    expect(text("imsmanifest.xml")).toContain(`href="${WRAPPER_FILE}"`);
  });

  it("injects the reporting script into content pages", () => {
    expect(text(`${CONTENT_FOLDER}/index.html`)).toContain(`data-scorm-index="0"`);
    expect(text(`${CONTENT_FOLDER}/topic-01/talk-01/index.html`)).toContain(`data-scorm-path="topic-01/talk-01/index.html"`);
  });

  it("injects the script before the closing body tag, so the page has parsed", () => {
    const home = text(`${CONTENT_FOLDER}/index.html`);
    expect(home.indexOf(PAGE_FILE)).toBeLessThan(home.indexOf("</body>"));
  });

  it("does not count wall pages towards completion", () => {
    expect(text(`${CONTENT_FOLDER}/talk.html`)).not.toContain(PAGE_FILE);
    expect(text(`${CONTENT_FOLDER}/lab.html`)).not.toContain(PAGE_FILE);
  });

  it("does not inject into an imported third-party SCO", () => {
    expect(text(`${CONTENT_FOLDER}/topic-01/scorm-quiz/${SCORM_CONTENT_FOLDER}/index.html`)).not.toContain(PAGE_FILE);
    // The Tutors page that frames it is still tracked.
    expect(text(`${CONTENT_FOLDER}/topic-01/scorm-quiz/index.html`)).toContain(PAGE_FILE);
  });

  it("sizes the progress denominator to the trackable pages only", () => {
    expect(text(RUNTIME_FILE)).toContain("var TOTAL_PAGES = 4;");
  });

  it("gives each page a stable index, so a rebuild does not reinterpret saved progress", () => {
    // Sorted page order: index.html, topic-01/index.html, topic-01/scorm-quiz/index.html, topic-01/talk-01/index.html
    expect(text(`${CONTENT_FOLDER}/topic-01/index.html`)).toContain(`data-scorm-index="1"`);
    expect(text(`${CONTENT_FOLDER}/topic-01/scorm-quiz/index.html`)).toContain(`data-scorm-index="2"`);
    expect(text(`${CONTENT_FOLDER}/topic-01/talk-01/index.html`)).toContain(`data-scorm-index="3"`);
  });

  it("leaves the template working directory out of the package", () => {
    expect(Object.keys(entries).some((name) => name.includes("vento"))).toBe(false);
  });

  it("removes its staging directory", () => {
    expect(fs.existsSync(path.join(scratch, ".scorm12-staging"))).toBe(false);
  });
});

describe("generateScormCourse: page order, names and pages it leaves alone", () => {
  let scratch = "";
  let site = "";

  async function build(details: Partial<Course>, folder = scratch): Promise<{ zip: string; entries: Record<string, string> }> {
    const zip = await generateScormCourse(details as Course, site, folder, { version: "2004" });
    const decoder = new TextDecoder();
    return { zip, entries: Object.fromEntries(Object.entries(unzip(new Uint8Array(fs.readFileSync(zip)))).map(([name, data]) => [name, decoder.decode(data)])) };
  }

  beforeAll(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-emit-order-"));
    site = path.join(scratch, "html");
    write(path.join(site, "index.html"), page("Home"));
    write(path.join(site, "talk", "index.html"), page("Talk"));
    write(path.join(site, "talk-02", "index.html"), page("Talk Two"));
    write(path.join(site, "Zoo", "index.html"), page("Zoo"));
    write(path.join(site, "talk", "notes.txt"), "<body>not a page</body>");
    write(path.join(site, "talk", "fragment.html"), "<p>no closing body tag</p>");
  });

  afterAll(() => {
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  it("numbers pages in plain string order of their whole path, not the order the folders are read", async () => {
    const { entries } = await build(course);
    const indexOf = (name: string) => /data-scorm-index="(\d+)"/.exec(entries[`${CONTENT_FOLDER}/${name}`] ?? "")?.[1];
    // "-" sorts before "/", so talk-02/ comes ahead of talk/, although the folder "talk" is read first.
    expect(["Zoo/index.html", "index.html", "talk-02/index.html", "talk/index.html"].map(indexOf)).toEqual(["0", "1", "2", "4"]);
  });

  it("adds the script once and keeps the rest of the page as it was", async () => {
    const { entries } = await build(course);
    const home = entries[`${CONTENT_FOLDER}/index.html`] ?? "";
    expect(home.replace(/ {4}<script[^>]*><\/script>\n/, "")).toBe(page("Home"));
  });

  it("leaves a page with no closing body tag, and a file that is not a page, unchanged", async () => {
    const { entries } = await build(course);
    expect(entries[`${CONTENT_FOLDER}/talk/fragment.html`]).toBe("<p>no closing body tag</p>");
    expect(entries[`${CONTENT_FOLDER}/talk/notes.txt`]).toBe("<body>not a page</body>");
    expect(entries[RUNTIME_FILE]).toContain("var TOTAL_PAGES = 5;");
  });

  it("lists only files that are in the package", async () => {
    const { entries } = await build(course);
    const listed = [...(entries["imsmanifest.xml"] ?? "").matchAll(/<file href="([^"]+)"/g)].map((match) => match[1]);
    expect(listed.sort((a, b) => (a < b ? -1 : 1))).toEqual(
      Object.keys(entries)
        .filter((name) => name !== "imsmanifest.xml")
        .sort((a, b) => (a < b ? -1 : 1))
    );
  });

  it.each([
    { details: { title: "T", courseId: "by-course-id", id: "by-id" }, name: "by-course-id-scorm2004.zip" },
    { details: { title: "T", id: "by-id" }, name: "by-id-scorm2004.zip" },
    { details: { title: "T" }, name: "course-scorm2004.zip" }
  ])("names a SCORM 2004 zip $name", async ({ details, name }) => {
    const { zip } = await build(details as Partial<Course>);
    expect(path.basename(zip)).toBe(name);
  });

  it.each([
    { title: "  Web Development  ", shown: "<title>Web Development</title>" },
    { title: "   ", shown: "<title>Tutors Course</title>" },
    { title: undefined, shown: "<title>Tutors Course</title>" }
  ])("titles the wrapper $shown", async ({ title, shown }) => {
    const { entries } = await build({ courseId: "titled", title } as Partial<Course>);
    expect(entries[WRAPPER_FILE]).toContain(shown);
  });

  it("clears what an interrupted build left in the staging folder", async () => {
    write(path.join(scratch, ".scorm2004-staging", "left-over", "old.html"), page("Old"));
    const { entries } = await build(course);
    expect(Object.keys(entries).some((name) => name.includes("left-over"))).toBe(false);
  });
});

describe("generateScormCourse: unusable input", () => {
  let scratch = "";

  beforeAll(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-emit-bad-"));
  });

  afterAll(() => {
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  it("refuses to package a course that has not been generated", () => {
    return expect(generateScormCourse(course, path.join(scratch, "missing"), scratch, { version: "1.2" })).rejects.toThrow(/no static course found/);
  });

  it("refuses to package a site with no trackable pages", () => {
    const site = path.join(scratch, "empty");
    write(path.join(site, "style.css"), "body {}");
    return expect(generateScormCourse(course, site, scratch, { version: "2004" })).rejects.toThrow(/no HTML pages found/);
  });
});
