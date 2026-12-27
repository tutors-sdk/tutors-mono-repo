import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseCourse } from "../../../src/course/generator/src/tutors.ts";

// Builds tutors.json beside this file: the course the reader's second-screen browser tests open.
// Run it again after changing a file below: pnpm exec tsx tests/fixtures/second-screen/build.mts
const slides = ["# Flexbox", "## Containers", "## Main axis", "## Cross axis"].join("\n\n---\n\n");
const files: Record<string, string> = {
  "course.md": "# Second Screen Course\n",
  "properties.yaml": "credits: Tutors\n",
  "topic-01/topic.md": "# Layout\n\nA week of layout\n",
  "topic-01/unit-1/topic.md": "# Flexbox\n",
  "topic-01/unit-1/book-a/01.Setup.md": "---\nsecondScreen:\n  steps:\n    Axes: talk-1#3\n---\n# Flexbox lab\n\nOpen the starter page.\n",
  "topic-01/unit-1/book-a/02.Axes.md": "# Axes\n\nMove the boxes along each axis.\n",
  "topic-01/unit-1/talk-1/talk.md": "# Flexbox slides\n\nThe two axes\n",
  "topic-01/unit-1/talk-1/slides.marp": `---\nmarp: true\n---\n\n${slides}\n`,
  "topic-01/unit-2/topic.md": "# Grid\n",
  "topic-01/unit-2/book-b/01.Setup.md": "# Grid lab\n\nDraw the grid.\n",
  "topic-01/unit-2/talk-1/talk.md": "# Grid slides\n\nRows and columns\n",
  "topic-01/unit-2/talk-1/grid.pdf": "%PDF",
  "topic-01/unit-3/topic.md": "# Practice\n",
  "topic-01/unit-3/book-c/01.Setup.md": "# Practice lab\n\nPut both together.\n",
  "topic-01/unit-3/note-1/note.md": "# Cheat sheet\n\nEvery property on one page.\n"
};

const holder = mkdtempSync(join(tmpdir(), "tutors-second-screen-"));
const root = join(holder, "course").replaceAll("\\", "/");
for (const [path, contents] of Object.entries(files)) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), contents);
}
const [course] = parseCourse(root, true);
writeFileSync(new URL("tutors.json", import.meta.url), `${JSON.stringify(course, null, 2)}\n`);
rmSync(holder, { recursive: true, force: true });
