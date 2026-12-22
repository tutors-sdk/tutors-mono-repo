/**
 * No test lets the tutors CLIs change the repository's own files (runway tier B).
 *
 * Loaded as a Vitest setup file, so it applies to every test file. The course folder the CLIs open on disk
 * (src/course/creation/src/course-fs.ts) refuses to write or move anything inside the repository with a
 * RepositoryChangeError; reading is unchanged, and a course in a scratch folder under the system temp folder,
 * where every test builds its courses, is written as before.
 *
 * The mutation runs need this. Stryker runs in place, in the repository, so a mutant that drops a command's folder
 * argument runs that command on "." instead: `tutors validate --fix` there renamed src/ to topic-src/ and tests/ to
 * topic-tests/, and the nightly mutation run then stopped with "vitest alias ... points at src/course/model/src/tutors.ts,
 * which does not exist" (Nightly 49913465507). With the guard the mutant's test fails, so the mutant is killed and the
 * repository is left as it was. tests/support/only-in.ts does the same for the tests that pass the CLIs an `open`;
 * this covers the ones that cannot, such as runTutors.
 */
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import type { FileSystemPort } from "../../src/course/rules/src/mod.ts";

// Under a DOM environment import.meta.url is not a file: URL; Vitest gives every module __dirname.
export const REPOSITORY = resolve(typeof __dirname === "string" ? __dirname : fileURLToPath(new URL(".", import.meta.url)), "../..");

export class RepositoryChangeError extends Error {
  constructor(op: string, path: string) {
    super(`Refused to ${op} ${path}: a test may not change the repository's own files (tests/support/keep-repository.ts).`);
    this.name = "RepositoryChangeError";
  }
}

/** Whether `path` is the repository or anything inside it. Exported for the guard's own tests. */
export function isInRepository(path: string): boolean {
  const rel = relative(REPOSITORY, resolve(path));
  return !rel.startsWith("..") && !isAbsolute(rel);
}

/** `port`, a course folder at `root`, with its writes and moves refused inside the repository. */
export function keepRepository(port: FileSystemPort, root: string): FileSystemPort {
  const refuse = (op: string, ...paths: string[]) => {
    for (const path of paths) if (isInRepository(resolve(root, path))) throw new RepositoryChangeError(op, resolve(root, path));
  };
  return {
    ...port,
    write: async (file, bytes) => {
      refuse("write", file);
      return port.write(file, bytes);
    },
    move: async (from, to) => {
      refuse("move", from, to);
      return port.move(from, to);
    }
  };
}

vi.mock("../../src/course/creation/src/course-fs.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/course/creation/src/course-fs.ts")>();
  return { ...real, diskCourse: (root: string) => keepRepository(real.diskCourse(root), root) };
});
