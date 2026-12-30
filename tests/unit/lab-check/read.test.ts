import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { missingFiles, readCourse, tokens, withoutWrapper } from "../../../src/course/lab-check/src/read.ts";
import { folderOf } from "../../support/pretend-machine.ts";

describe("reading a page of notes", () => {
  it("splits it into headings, paragraphs and code, each with its line", () => {
    expect(tokens("---\ntitle: x\n---\n# One ##\n\nSome\nwords\n- a\n- b\n1. c\n\n~~~js\nconst a = 1;\n\n# no\n~~~\n\n```Bash\nls\n```\nend")).toEqual([
      { type: "heading", text: "One", line: 4 },
      { type: "para", text: "Some words", line: 6 },
      { type: "para", text: "- a", line: 8 },
      { type: "para", text: "- b", line: 9 },
      { type: "para", text: "1. c", line: 10 },
      { type: "code", lang: "js", code: "const a = 1;\n\n# no", line: 12 },
      { type: "code", lang: "bash", code: "ls", line: 18 },
      { type: "para", text: "end", line: 21 }
    ]);
  });

  it("reads a heading glued to a closing fence, Windows line ends and a fence nobody closed", () => {
    expect(tokens("~~~\r\nx\r\n~~~## Next\r\n~~~\r\ny")).toEqual([
      { type: "code", lang: "", code: "x", line: 1 },
      { type: "heading", text: "Next", line: 3 },
      { type: "code", lang: "", code: "y", line: 4 }
    ]);
  });

  it("does not take a rule across the page for front matter", () => {
    expect(tokens("---\nwords")).toEqual([{ type: "para", text: "--- words", line: 1 }]);
    expect(tokens("#hashtag")).toEqual([{ type: "para", text: "#hashtag", line: 1 }]);
  });
});

describe("reading a course", () => {
  const course = {
    "course.md": "# Course",
    "topic-10/book-a/01.md": "# Ten",
    "topic-2/unit/book-b/00.Lab-2.md": "# Objectives",
    "topic-2/unit/book-b/01.md": "No heading",
    "topic-2/unit/book-b/2.Setup.md": "# Set up",
    "topic-2/unit/book-b/10.Exercises.md": "# Exercises",
    "topic-2/unit/book-b/notes.txt": "",
    ".git/book-hidden/01.md": "# no",
    "node_modules/book-package/01.md": "# no"
  };

  it("finds every lab in teaching order, with its steps in theirs", () => {
    const labs = readCourse(folderOf(course));
    expect(labs.map(({ id, title, finished }) => ({ id, title, finished }))).toEqual([
      { id: "topic-2/unit/book-b", title: "Lab 2", finished: null },
      { id: "topic-10/book-a", title: "01", finished: null }
    ]);
    expect(labs[0].steps.map(({ file, name, title, exercises }) => ({ file, name, title, exercises }))).toEqual([
      { file: "topic-2/unit/book-b/00.Lab-2.md", name: "Lab-2", title: "Objectives", exercises: false },
      { file: "topic-2/unit/book-b/01.md", name: "01", title: "01", exercises: false },
      { file: "topic-2/unit/book-b/2.Setup.md", name: "Setup", title: "Set up", exercises: false },
      { file: "topic-2/unit/book-b/10.Exercises.md", name: "Exercises", title: "Exercises", exercises: true }
    ]);
  });

  it("reads a single lab's own folder", () => {
    const [lab] = readCourse(join(folderOf(course), "topic-10/book-a"));
    expect(lab).toMatchObject({ id: "book-a", steps: [{ file: "01.md" }] });
    expect(readCourse(folderOf({ "book-empty/readme.txt": "" }))[0]).toMatchObject({ title: "book-empty", steps: [] });
  });

  it("opens the finished project, without its wrapping folder or the author's leftovers", () => {
    const zip = (files: string[]) => zipSync(Object.fromEntries(files.map((name) => [name, strToU8(name)])));
    const root = folderOf({
      "book-1/01.md": "",
      "book-1/archives/a.zip": zip(["play/a.js", "play/src/b.js", "play/node_modules/x/i.js", "__MACOSX/play/a.js", "play/.DS_Store"]),
      "book-2/01.md": "",
      "book-2/archive/a.zip": zip(["a.js", "src/b.js"]),
      "book-3/archives/readme.txt": ""
    });
    const [one, two, three] = readCourse(root).map((lab) => lab.finished);
    expect(Object.keys(one ?? {})).toEqual(["a.js", "src/b.js"]);
    expect(Object.keys(two ?? {})).toEqual(["a.js", "src/b.js"]);
    expect(three).toBeNull();
    expect(withoutWrapper({ "a.js": new Uint8Array(), "src/": new Uint8Array() })).toEqual({ "a.js": new Uint8Array() });
    expect(withoutWrapper({})).toEqual({});
  });

  it("finds a single lab's pictures in its own folder", () => {
    const root = join(folderOf({ "book-1/01.md": "![](img/1.png)\n![](img/2.png)", "book-1/img/1.png": "" }), "book-1");
    expect(missingFiles(readCourse(root)[0], root)).toEqual([{ file: "01.md", line: 2, url: "img/2.png" }]);
  });

  it("lists the pictures and downloads that are not there", () => {
    const root = folderOf({
      "book-1/01.md":
        '![](img/1.png)\n![a](img/2%20(b).png "x") and [zip](archives/a.zip#top)\n<img src="img/3.png">\n[web](https://a.ie) [top](#x) [root](/a) [mail](mailto:a@b.ie)\n~~~\n![](img/4.png)\n~~~\n![](<img/5.png>)',
      "book-1/img/1.png": "",
      "book-1/img/2 (b).png": ""
    });
    expect(missingFiles(readCourse(root)[0], root)).toEqual([
      { file: "book-1/01.md", line: 2, url: "archives/a.zip#top" },
      { file: "book-1/01.md", line: 3, url: "img/3.png" },
      { file: "book-1/01.md", line: 8, url: "img/5.png" }
    ]);
  });
});
