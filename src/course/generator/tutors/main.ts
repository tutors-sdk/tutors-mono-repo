import {
  parseCourse,
  generateDynamicCourse,
  copyAssets,
} from "@tutors/tutors-gen-lib";
import * as fs from "node:fs";
import process from "node:process";
import packageJson from "./package.json" with { type: "json" };

const versionStr = `tutors: ${packageJson.version}`;

if (!fs.existsSync("course.md")) {
  process.stdout.write("Cannot locate course.md. Please change to course folder and try again.\n");
} else {
  const srcFolder = process.cwd();
  const destFolder = `${srcFolder}/json`;
  const [course, lr] = parseCourse(srcFolder);
  await generateDynamicCourse(course, destFolder);
  copyAssets(lr, destFolder);
}
process.stdout.write(`${versionStr}\n`);  