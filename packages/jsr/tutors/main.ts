import {
  parseCourse,
  generateDynamicCourse,
  copyAssets,
} from "@tutors/tutors-gen-lib";
import * as fs from "node:fs";
import process from "node:process";
import { useCliOutput } from "@tutors/logger-core";
import packageJson from "./package.json" with { type: "json" };

const versionStr = `tutors: ${packageJson.version}`;

// What the generator reports reads as one short line a person can act on (Rule 0292).
useCliOutput("tutors");

if (!fs.existsSync("course.md")) {
  process.stdout.write("Cannot locate course.md. Please change to course folder and try again.\n");
} else {
  const srcFolder = process.cwd();
  const destFolder = `${srcFolder}/json`;
  const [course, lr] = parseCourse(srcFolder);
  generateDynamicCourse(course, destFolder);
  copyAssets(lr, destFolder);
}
process.stdout.write(`${versionStr}\n`);  