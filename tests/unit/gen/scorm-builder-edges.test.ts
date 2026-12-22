import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Course, Lo, Scorm } from "@tutors/tutors-model-lib";

// The reader's tree decorator reads Svelte runes, which need a plain stand-in under Node.
vi.mock("../../../src/platform/runes/src/index.svelte.ts", () => {
  const rune = <T>(initial: T) => ({ value: initial });
  return { rune, contentLocks: rune(new Map<string, boolean>()), isEducator: rune(false), locksLoaded: rune(false), tutorsId: rune(null), currentCourse: rune(null) };
});

import { decorateCourse, generateDynamicCourse, parseCourse } from "../../../src/course/generator/src/tutors.ts";
import { injectCourseUrl, loadPropertyFlags } from "@tutors/tutors-model-lib";
import { decorateCourseTree } from "../../../src/services/course/src/course/services/lo-tree.ts";

/**
 * The corners of the SCORM additions the import and export journeys do not reach: a package
 * that cannot be read, a folder with no package yet, a package with no frontmatter, every
 * spelling of the version an author may write, and the http rewrite a local reader needs.
 */
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const MANIFEST = `<?xml version="1.0"?>
<manifest identifier="M"><metadata><schemaversion>1.2</schemaversion></metadata>
<organizations default="O"><organization identifier="O"><title>Vendor Title</title><item identifier="I" identifierref="R"><title>Vendor Title</title></item></organization></organizations>
<resources><resource identifier="R" type="webcontent" adlcp:scormtype="sco" href="index.html"><file href="index.html"/></resource></resources></manifest>`;

function folder(files: Record<string, string | Buffer>): string {
  const root = join(mkdtempSync(join(tmpdir(), "tutors-scorm-edges-")), "course").replaceAll("\\", "/");
  roots.push(dirname(root));
  for (const [path, contents] of Object.entries({ "course.md": "# Course\nA course\n", "topic-01/topic.md": "# Topic\nA topic\n", ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), contents);
  }
  return root;
}

function find(los: Lo[], id: string): Lo | undefined {
  for (const lo of los) {
    if (lo.id === id) return lo;
    const found = find(lo.los ?? [], id);
    if (found) return found;
  }
  return undefined;
}

describe("building a scorm learning object", () => {
  it("says why when the package cannot be read, and leaves the object without a launch address", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const [course] = parseCourse(folder({ "topic-01/scorm-broken/vendor.zip": Buffer.from("not a zip at all") }));
    const lo = find(course.los, "scorm-broken") as Scorm;
    expect(lo.scorm).toBeUndefined();
    expect(log.mock.calls.flat().join("\n")).toMatch(/Tutors could not read the SCORM package in .*scorm-broken: /);
  });

  it("says what it expected when the folder has no package yet", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const [course] = parseCourse(folder({ "topic-01/scorm-empty/notes.txt": "to come" }));
    expect((find(course.los, "scorm-empty") as Scorm).scorm).toBeUndefined();
    expect(log.mock.calls.flat().join("\n")).toMatch(/No SCORM package found in .*scorm-empty\. Expected an imsmanifest\.xml, or a \.zip containing one\./);
  });

  it("takes the package's own title and sets no mastery score when the author wrote no markdown", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const [course] = parseCourse(folder({ "topic-01/scorm-bare/imsmanifest.xml": MANIFEST, "topic-01/scorm-bare/index.html": "<html></html>" }), true);
    const lo = find(course.los, "scorm-bare") as Scorm;
    expect(lo.scormFile).toBe("index.html");
    expect(lo.title).toBe("Vendor Title");
    expect(lo).not.toHaveProperty("masteryScore");
  });

  it("ignores a mastery score that is not a number", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const [course] = parseCourse(
      folder({ "topic-01/scorm-odd/imsmanifest.xml": MANIFEST, "topic-01/scorm-odd/index.html": "<html></html>", "topic-01/scorm-odd/scorm-odd.md": "---\nmasteryScore: high\n---\n# Odd\n" }),
      true
    );
    expect(find(course.los, "scorm-odd")).not.toHaveProperty("masteryScore");
  });
});

describe("generating a dynamic course", () => {
  it("writes tutors.json, a player beside each package and the netlify file, and says it did", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const source = folder({ "properties.yaml": "credits: Tutors\n", "topic-01/scorm-quiz/imsmanifest.xml": MANIFEST, "topic-01/scorm-quiz/index.html": "<html></html>" });
    const [course] = parseCourse(source, true);
    const out = join(dirname(source), "out");
    expect(await generateDynamicCourse(course, out)).toBe(true);
    expect(JSON.parse(readFileSync(join(out, "tutors.json"), "utf8")).title).toBe("Course");
    expect(existsSync(join(out, "topic-01/scorm-quiz/play.html"))).toBe(true);
    expect(existsSync(join(out, "netlify.toml"))).toBe(true);
  });

  it("decorates a course tree with its routes", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const [course] = parseCourse(folder({}), true);
    course.route = "unset";
    decorateCourse(course);
    expect(course.route).toMatch(/^\/course/);
  });
});

describe("the scorm block in properties.yaml", () => {
  const flags = (scorm: unknown) => {
    const course = { properties: { scorm }, los: [] } as unknown as Course;
    loadPropertyFlags(course);
    return course;
  };

  it.each([
    ["1_2", ["1.2"]],
    [12, ["1.2"]],
    [1.2, ["1.2"]],
    [" 2004 ", ["2004"]],
    [2004, ["2004"]],
    ["both", ["1.2", "2004"]]
  ])("reads version %j as %j", (version, expected) => {
    expect(flags({ version }).scormVersions).toEqual(expected);
  });

  it("keeps both profiles when the block is not an object", () => {
    expect(flags("1.2").scormVersions).toEqual(["1.2", "2004"]);
    expect(flags(undefined).scormVersions).toEqual(["1.2", "2004"]);
  });

  it("reads the identifier as a string", () => {
    expect(flags({ identifier: 42 }).scormIdentifier).toBe("42");
    expect(flags({ version: "2004" })).not.toHaveProperty("scormIdentifier");
  });
});

describe("course urls in launch addresses", () => {
  it("touches a scorm field only on a scorm learning object", () => {
    const web = { type: "web", route: "/web/{{COURSEURL}}/x", scorm: "https://{{COURSEURL}}/x" } as unknown as Lo;
    injectCourseUrl([web], "c", "c.example");
    expect((web as unknown as Scorm).scorm).toBe("https://{{COURSEURL}}/x");
  });

  it("serves pdfs and whiteboards over http when the reader is local", () => {
    const course = {
      type: "course",
      id: "c",
      route: "/course/{{COURSEURL}}",
      los: [
        {
          type: "topic",
          id: "t",
          route: "/topic/{{COURSEURL}}/t",
          los: [
            { type: "talk", id: "talk", route: "/talk/{{COURSEURL}}/t/talk", pdf: "https://{{COURSEURL}}/t/talk/talk.pdf", los: [] },
            { type: "whiteboard", id: "wb", route: "/whiteboard/{{COURSEURL}}/t/wb", excalidraw: "https://{{COURSEURL}}/t/wb/board.excalidraw", los: [] }
          ]
        }
      ]
    } as unknown as Course;
    decorateCourseTree(course, "localhost:5173", "localhost:5173", "http://");
    const all = course.los[0]!.los!;
    expect((all[0] as unknown as { pdf: string }).pdf).toBe("http://localhost:5173/t/talk/talk.pdf");
    expect((all[1] as unknown as { excalidraw: string }).excalidraw).toBe("http://localhost:5173/t/wb/board.excalidraw");
  });
});
