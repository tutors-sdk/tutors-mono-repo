import { describe, it, expect, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { toSnakeCase, generateLlms } from "../../../src/course/generator/src/utils/llms.ts";
import * as fileUtils from "../../../src/course/generator/src/utils/file-utils.ts";

describe("llms: toSnakeCase", () => {
  it("converts spaces to hyphens", () => {
    expect(toSnakeCase("hello world")).toBe("hello-world");
  });

  it("converts uppercase letters to lowercase", () => {
    expect(toSnakeCase("Hello World")).toBe("hello-world");
  });

  it("removes special characters", () => {
    expect(toSnakeCase("hello@world!")).toBe("helloworld");
  });

  it("preserves numbers", () => {
    expect(toSnakeCase("topic 42")).toBe("topic-42");
  });

  it("returns empty string for empty input", () => {
    expect(toSnakeCase("")).toBe("");
  });

  it("leaves already-kebab-case strings unchanged (hyphens are stripped as non-alphanumeric)", () => {
    // The regex [^a-z0-9\s] removes hyphens, so "hello-world" becomes "helloworld"
    expect(toSnakeCase("hello-world")).toBe("helloworld");
  });

  it("collapses multiple spaces into a single hyphen", () => {
    expect(toSnakeCase("hello   world")).toBe("hello-world");
  });

  it("handles mixed special characters and spaces", () => {
    // & is removed, surrounding spaces collapse via \s+ into a single hyphen
    expect(toSnakeCase("Web Dev & Design 101")).toBe("web-dev-design-101");
  });

  it("handles strings with only special characters", () => {
    expect(toSnakeCase("!@#$%")).toBe("");
  });

  it("handles strings with leading and trailing spaces", () => {
    expect(toSnakeCase("  hello  ")).toBe("-hello-");
  });
});

function makeCourse(overrides: Record<string, unknown> = {}): any {
  return {
    type: "course",
    title: "Test Course",
    contentMd: "# Test Course\nSome content",
    route: "/course/{{COURSEURL}}",
    los: [],
    properties: { credits: "Lecturer Name", llm: 0, ...(overrides.properties as Record<string, unknown>) },
    ...overrides
  };
}

describe("llms: generateLlms", () => {
  // The generator sets `properties` from properties.yaml alone, so a course without that file has none.
  it("writes nothing, and does not fail, for a course with no properties", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "llms-"));
    await generateLlms({ type: "course", title: "Demo", los: [] } as unknown as Parameters<typeof generateLlms>[0], folder);
    expect(fs.readdirSync(folder)).toEqual([]);
    fs.rmSync(folder, { recursive: true });
  });

  let testDir: string;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (testDir && fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it("does not create llms directory when llm is 0", async () => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "llms-test-"));
    const course = makeCourse({ properties: { credits: "Author", llm: 0 } });
    await generateLlms(course, testDir);
    expect(fs.existsSync(path.join(testDir, "llms"))).toBe(false);
  });

  it("does not create llms directory when llm is undefined", async () => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "llms-test-"));
    const course = makeCourse({ properties: { credits: "Author" } });
    await generateLlms(course, testDir);
    expect(fs.existsSync(path.join(testDir, "llms"))).toBe(false);
  });

  it("excludes hidden content and descendants from markdown and PDF exports while preserving topic filenames", async () => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "llms-test-"));
    const compressToZip = vi.spyOn(fileUtils, "compressToZip").mockResolvedValue(undefined);
    const talk = {
      type: "talk",
      title: "Public Talk",
      contentMd: "# Public Talk\nPublic slides",
      route: "/talk/{{COURSEURL}}/public-talk",
      pdfFile: "slides.pdf"
    };
    const course = makeCourse({
      properties: { credits: "Author", llm: 1 },
      los: [
        {
          type: "topic",
          title: "Hidden Topic",
          contentMd: "# Hidden Topic\nHidden topic body",
          hide: true,
          los: [
            { ...talk, title: "Hidden Topic Talk", route: "/talk/{{COURSEURL}}/hidden-topic-talk" },
            {
              type: "topic",
              title: "Hidden Descendant",
              contentMd: "# Hidden Descendant\nHidden descendant body",
              los: []
            }
          ]
        },
        {
          type: "topic",
          title: "Public Topic",
          contentMd: "# Public Topic\nPublic topic body",
          los: [
            talk,
            { ...talk, title: "Hidden Talk", hide: true, route: "/talk/{{COURSEURL}}/hidden-talk" },
            { type: "note", title: "Hidden Note", contentMd: "# Hidden Note\nHidden note body", hide: true },
            {
              type: "unit",
              title: "Hidden Unit",
              contentMd: "# Hidden Unit\nHidden unit body",
              hide: true,
              los: [{ ...talk, title: "Hidden Unit Talk", route: "/talk/{{COURSEURL}}/hidden-unit-talk" }]
            }
          ]
        }
      ]
    });

    await generateLlms(course, testDir);

    const llmFolder = path.join(testDir, "llms");
    const topicsFolder = path.join(llmFolder, "topics");
    expect(fs.readdirSync(topicsFolder)).toEqual(["02-public-topic-llms.txt"]);
    for (const file of [path.join(llmFolder, "test-course-complete-llms.txt"), path.join(topicsFolder, "02-public-topic-llms.txt")]) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content).toContain("Public Topic");
      expect(content).toContain("Public slides");
      expect(content).not.toContain("Hidden");
    }
    expect(compressToZip.mock.calls).toEqual([
      [[".//public-talk/slides.pdf"], path.join(llmFolder, "test-course-complete-pdfs.zip")],
      [[".//public-talk/slides.pdf"], path.join(topicsFolder, "02-public-topic-pdfs.zip")]
    ]);
    expect(course.los[0].los[0].hide).toBeUndefined();
  });

  it("settles only when its PDF zips do, so a zip that cannot be written fails the build", async () => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "llms-test-"));
    vi.spyOn(fileUtils, "compressToZip").mockRejectedValue(new Error("disk full"));
    const course = makeCourse({
      properties: { credits: "Author", llm: 1 },
      los: [
        {
          type: "topic",
          title: "Topic",
          contentMd: "# Topic",
          los: [{ type: "talk", title: "Talk", contentMd: "# Talk", route: "/talk/{{COURSEURL}}/talk", pdfFile: "slides.pdf" }]
        }
      ]
    });

    await expect(generateLlms(course, testDir)).rejects.toThrow("disk full");
  });

  it("creates llms output with expected content when llm is 1", async () => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "llms-test-"));

    const course = makeCourse({
      los: [
        {
          type: "topic",
          title: "Topic One",
          contentMd: "# Topic One\nTopic content",
          route: "/topic/{{COURSEURL}}/topic-one",
          hide: false,
          los: [
            {
              type: "note",
              title: "A Note",
              contentMd: "# A Note\nNote body text",
              route: "/note/{{COURSEURL}}/topic-one/a-note"
            }
          ]
        }
      ],
      properties: { credits: "Test Author", llm: 1 }
    });

    await generateLlms(course, testDir);

    const llmFolder = path.join(testDir, "llms");
    expect(fs.existsSync(llmFolder)).toBe(true);

    const completeLlmsFile = path.join(llmFolder, "test-course-complete-llms.txt");
    expect(fs.existsSync(completeLlmsFile)).toBe(true);

    const content = fs.readFileSync(completeLlmsFile, "utf-8");
    expect(content).toContain("Test Course");
    expect(content).toContain("<SYSTEM>");
    expect(content).toContain("Test Author");
    expect(content).toContain("Topic One");
    expect(content).toContain("Note body text");

    const topicsFolder = path.join(llmFolder, "topics");
    const topicFile = path.join(topicsFolder, "00-topic-one-llms.txt");
    expect(fs.existsSync(topicFile)).toBe(true);

    const topicContent = fs.readFileSync(topicFile, "utf-8");
    expect(topicContent).toContain("Topic One");
    expect(topicContent).toContain("<SYSTEM>");
  });
});
