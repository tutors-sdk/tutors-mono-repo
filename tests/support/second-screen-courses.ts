import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseCourse } from "../../src/course/generator/src/tutors.ts";
import { decorateCourseTree, type Course, type Lo } from "../../src/course/model/src/tutors.ts";

/** Courses whose labs name what goes on a second screen (issue #784), as files and as the reader loads them once built. */
export type FileMap = Record<string, string>;

/** A topic with a talk beside `book-a`, and more of them elsewhere. `frontMatter` is what the lab's first step starts with. */
export function pairedCourse(frontMatter: string): FileMap {
  return {
    "course.md": "# Course\n",
    "netlify.toml": '[build]\n  publish = "json"\n',
    "topic-01/topic.md": "# Topic 1\n",
    "topic-01/unit-1/topic.md": "# Unit 1\n",
    "topic-01/unit-1/book-a/01.Setup.md": frontMatter === "" ? "# Setup\n" : `---\n${frontMatter}\n---\n# Setup\n`,
    "topic-01/unit-1/book-a/02.Build.md": "# Build\n",
    "topic-01/unit-1/book-a/03.Tidy Up.md": "# Tidy up\n",
    "topic-01/unit-1/talk-1/talk.md": "# Talk one\n",
    "topic-01/unit-1/talk-1/talk-1.pdf": "%PDF",
    "topic-01/unit-1/note-1/note.md": "# Note one\n",
    "topic-01/unit-1/working/readme.txt": "mine",
    "topic-01/unit-2/topic.md": "# Unit 2\n",
    "topic-01/unit-2/talk-1/talk.md": "# Talk one of unit two\n",
    "topic-01/unit-2/talk-1/talk-1.pdf": "%PDF",
    "topic-01/unit-2/talk-only/talk.md": "# Only here\n",
    "topic-01/unit-2/talk-only/talk-only.pdf": "%PDF",
    "topic-01/unit-2/talk-twice/talk.md": "# Twice\n",
    "topic-01/unit-2/talk-twice/talk-twice.pdf": "%PDF",
    "topic-01/unit-3/topic.md": "# Unit 3\n",
    "topic-01/unit-3/talk-twice/talk.md": "# Twice again\n",
    "topic-01/unit-3/talk-twice/talk-twice.pdf": "%PDF",
    "topic-01/unit-3/paneltalk-1/talk.md": "# Panel talk\n",
    "topic-01/unit-3/paneltalk-1/talk.pdf": "%PDF",
    "topic-01/unit-3/panelvideo-1/video.md": "# Panel video\n",
    "topic-01/unit-3/panelvideo-1/videoid": "abc123\n",
    "topic-01/unit-3/web-1/web.md": "# Web\n",
    "topic-01/unit-3/web-1/weburl": "https://example.com\n",
    "topic-02/topic.md": "# Topic 2\n",
    "topic-02/talk-other/talk.md": "# Other topic\n",
    "topic-02/talk-other/talk-other.pdf": "%PDF"
  };
}

/** Ways to name something for the second screen: the reader and `tutors validate` have to agree about every one. */
export const PAIRINGS = ["talk-1", "talk-1#12", "talk-1#0", "unit-2/talk-1", "/talk-1/", "talk-only", "talk-twice", "unit-3/talk-twice", "note-1", "paneltalk-1", "panelvideo-1", "web-1", "book-a", "talk-other", "talk-9", "only", "'#2'"];

/** Builds the files with the generator and loads the result as the reader does, from its JSON. */
export function builtCourse(files: FileMap): Course {
  const holder = mkdtempSync(join(tmpdir(), "tutors-second-screen-"));
  const root = join(holder, "course").replaceAll("\\", "/");
  try {
    for (const [path, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), contents);
    }
    const [built] = parseCourse(root, true);
    const course = JSON.parse(JSON.stringify(built)) as Course;
    decorateCourseTree(course, "paired", "paired.netlify.app");
    return course;
  } finally {
    rmSync(holder, { recursive: true, force: true });
  }
}

/** The first lab of the course those files make. */
export function builtLab(files: FileMap): Lo {
  return [...builtCourse(files).loIndex.values()].find((lo) => lo.type === "lab")!;
}
