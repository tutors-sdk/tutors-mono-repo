import type { CourseSpec } from "./types.ts";
import { slugify, defaultSpec } from "./types.ts";
import { writeCourseToFilesystem, nextStepsMessage, CourseDirectoryExistsError } from "./scaffolder.ts";
import { prompt as readLine } from "./prompt.ts";
import packageJson from "../package.json" with { type: "json" };

/** Asks one question and returns the answer line, or null at the end of input. Tests pass their own. */
export type Ask = (message: string) => string | null;

let prompt: Ask = readLine;

function promptRequired(message: string): string {
  const value = prompt(message);
  if (!value || value.trim().length === 0) {
    process.stderr.write("This field is required.\n");
    return promptRequired(message);
  }
  return value.trim();
}

function promptNumber(message: string, min: number, max: number, fallback: number): number {
  const value = prompt(`${message} (${min}-${max}, default: ${fallback})`);
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n) || n < min || n > max) {
    process.stderr.write(`Please enter a number between ${min} and ${max}.\n`);
    return promptNumber(message, min, max, fallback);
  }
  return n;
}

function promptYesNo(message: string, fallback: boolean): boolean {
  const value = prompt(`${message} (y/n, default: ${fallback ? "y" : "n"})`);
  if (!value) return fallback;
  return value.toLowerCase().startsWith("y");
}

export function runCli(outputDir = ".", ask: Ask = readLine): void {
  prompt = ask;
  process.stdout.write(`\n  Welcome to Tutors Course Creator (${packageJson.version})\n`);

  const courseName = promptRequired("  Course name:");
  const lecturerName = prompt("  Your name (optional):") || "";
  const courseId = slugify(courseName) || defaultSpec.courseId;
  const unitCount = promptNumber("  Number of units on the home page", 1, 12, defaultSpec.unitCount);
  const includeSide = promptYesNo("  Include a Side unit?", defaultSpec.includeSide);
  const topicsPerUnit = promptNumber("  Number of topics per unit", 1, 12, defaultSpec.topicsPerUnit);
  const includeNotes = promptYesNo("  Include a note in each topic?", defaultSpec.includeNotes);
  const includeLabs = promptYesNo("  Include a lab in each topic?", defaultSpec.includeLabs);
  const includeCalendar = promptYesNo("  Include a calendar?", defaultSpec.includeCalendar);
  const includeEnrollment = promptYesNo("  Include an enrollment list?", defaultSpec.includeEnrollment);
  const includeGitignore = promptYesNo("  Include a .gitignore?", defaultSpec.includeGitignore);
  const includeReadme = promptYesNo("  Include a README?", defaultSpec.includeReadme);
  // Only worth asking for a description when a README is actually being written.
  const readmeDescription = includeReadme ? prompt("  Short description for the README (optional):") || "" : "";

  const spec: CourseSpec = {
    courseName,
    lecturerName: lecturerName.trim(),
    courseId,
    unitCount,
    includeSide,
    topicsPerUnit,
    includeNotes,
    includeLabs,
    includeCalendar,
    includeEnrollment,
    includeGitignore,
    includeReadme,
    readmeDescription: readmeDescription.trim()
  };

  process.stdout.write(`\n  Creating course in ${outputDir}/${courseId}/ ...\n`);
  try {
    writeCourseToFilesystem(spec, outputDir);
  } catch (error) {
    // Never print the publishing steps for a course that was not (fully) created.
    const reason = error instanceof CourseDirectoryExistsError ? error.message : `Could not create the course: ${String(error)}`;
    process.stderr.write(`\n  ${reason}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(nextStepsMessage(spec));
}
