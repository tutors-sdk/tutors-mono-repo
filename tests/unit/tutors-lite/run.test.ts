import { test } from "vitest";
import { assert, assertEquals, assertStringIncludes } from "../../support/std-assert.ts";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { generateStaticCourse, parseCourse } from "@tutors/tutors-gen-lib";
import { runTutorsLite } from "../../../src/course/generator/tutors-lite/src/run.ts";

// Issue #529: the exit status of tutors-lite is what CI and publishing scripts read,
// so a failed or missing-input build must not exit 0.

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const mainTs = path.join(repo, "src/course/generator/tutors-lite/main.ts");
const tsx = path.join(repo, "node_modules/tsx/dist/cli.mjs");
const ventoFolder = path.join(repo, "src/course/generator/src/templates/vento");
// A 1x1 PNG: enough for copyAssets to have something to copy.
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

function tempCourse(withCourseMd = true): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-lite-"));
  if (withCourseMd) {
    fs.writeFileSync(path.join(root, "course.md"), "# Course\nA course\n");
    fs.writeFileSync(path.join(root, "course.png"), png);
    fs.mkdirSync(path.join(root, "topic-01"));
    fs.writeFileSync(path.join(root, "topic-01/topic.md"), "# Topic 1\nA topic\n");
    fs.writeFileSync(path.join(root, "topic-01/topic.png"), png);
  }
  return root;
}

async function runCli(cwd: string): Promise<{ code: number; stderr: string }> {
  // The command a lecturer's tutors website runs, as its own process: the exit status is what CI reads.
  const output = spawnSync(process.execPath, [tsx, mainTs], { cwd, encoding: "utf8" });
  return { code: output.status ?? -1, stderr: output.stderr };
}

test("tutors-lite: a folder with no course.md exits nonzero with a diagnostic", async () => {
  const root = tempCourse(false);
  try {
    const { code, stderr } = await runCli(root);
    assert(code !== 0, `expected a nonzero exit, got ${code}`);
    assertStringIncludes(stderr, "Cannot locate course.md");
    assert(!fs.existsSync(path.join(root, "html")));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("tutors-lite: a valid course generates html, copies assets and exits zero", async () => {
  const root = tempCourse();
  try {
    const { code, stderr } = await runCli(root);
    assertEquals(code, 0, stderr);
    assert(fs.existsSync(path.join(root, "html/index.html")));
    assert(fs.existsSync(path.join(root, "html/topic-01/index.html")));
    assert(fs.existsSync(path.join(root, "html/topic-01/topic.png")));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("tutors-lite: a false generator result returns a nonzero exit code and skips copyAssets", async () => {
  const root = tempCourse();
  let copied = false;
  try {
    const code = await runTutorsLite(root, ventoFolder, {
      parseCourse,
      generateStaticCourse: () => Promise.resolve(false),
      copyAssets: () => {
        copied = true;
      }
    });
    assertEquals(code, 1);
    assertEquals(copied, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("tutors-lite: a template that fails to render returns a nonzero exit code and copies no assets", async () => {
  const root = tempCourse();
  const brokenVento = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-lite-vento-"));
  try {
    fs.cpSync(ventoFolder, brokenVento, { recursive: true });
    // Reading a property of undefined: rendering the course home page throws.
    fs.writeFileSync(path.join(brokenVento, "Composite.vto"), "<h1>{{ it.lo.missing.title }}</h1>\n");
    let copied = false;
    const code = await runTutorsLite(root, brokenVento, {
      parseCourse,
      generateStaticCourse,
      copyAssets: () => {
        copied = true;
      }
    });
    assertEquals(code, 1);
    assertEquals(copied, false);
    assert(!fs.existsSync(path.join(root, "html/topic-01/topic.png")));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(brokenVento, { recursive: true, force: true });
  }
});
