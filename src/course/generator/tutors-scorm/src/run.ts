import { copyAssets, generateScormCourse, generateStaticCourse, parseCourse } from "@tutors/tutors-gen-lib";
import * as fs from "node:fs";
import * as path from "node:path";
import process from "node:process";

/** The generator calls tutors-scorm makes, injectable so a test can stand in for any one of them. */
export interface ScormGenerator {
  parseCourse: typeof parseCourse;
  generateStaticCourse: typeof generateStaticCourse;
  copyAssets: typeof copyAssets;
  generateScormCourse: typeof generateScormCourse;
}

const defaultGenerator: ScormGenerator = { parseCourse, generateStaticCourse, copyAssets, generateScormCourse };

/**
 * Builds the course in `srcFolder` as a tutors-lite website under `scorm/build`, then wraps it as one SCORM
 * package per version the course asks for (properties.yaml `scorm.version`, both by default), and returns
 * the exit code: 0 when every package was written, 1 when course.md is missing or the website build fails.
 */
export async function runTutorsScorm(srcFolder: string, srcVentoFolder: string = "", generator: ScormGenerator = defaultGenerator): Promise<number> {
  if (!fs.existsSync(path.join(srcFolder, "course.md"))) {
    process.stderr.write("Cannot locate course.md. Please change to course folder and try again.\n");
    return 1;
  }
  const destFolder = `${srcFolder}/scorm`;
  // The package payload is an ordinary tutors-lite site; SCORM only wraps it.
  const htmlFolder = `${destFolder}/build`;
  const [course, lr] = generator.parseCourse(srcFolder);
  if (!(await generator.generateStaticCourse(course, htmlFolder, srcVentoFolder))) {
    process.stderr.write("tutors-scorm: the website build failed, so no SCORM package was written.\n");
    return 1;
  }
  generator.copyAssets(lr, htmlFolder);
  for (const version of course.scormVersions ?? ["1.2", "2004"]) {
    const zip = await generator.generateScormCourse(course, htmlFolder, destFolder, { version, identifier: course.scormIdentifier });
    process.stdout.write(`SCORM ${version} package written to ${zip}\n`);
  }
  return 0;
}
