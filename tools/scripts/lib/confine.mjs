// A path named on a repo script's command line, held to the folders that script may read or write. The scripts
// write into the repository or a temporary folder; one that names anywhere else stops before it touches a file.
// The generator (src/course/generator) takes no part: its paths are the course and output folders a course author
// names to the tutors CLI, which may be anywhere on their machine, so a script confines a path before handing it over.
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";

/** True when `path` is `root` or inside it. Both are absolute. */
export function isInside(path, root) {
  const prefix = root.endsWith(sep) ? root : root + sep;
  return path === root || path.startsWith(prefix);
}

/**
 * `path` made absolute (against the working directory), when it is inside one of `roots`; otherwise throws.
 * `roots` defaults to the working directory and the system's temporary folder.
 *
 * @param {string} path
 * @param {string[]} [roots]
 * @returns {string}
 */
export function confinedPath(path, roots = [process.cwd(), tmpdir()]) {
  const full = resolve(path);
  for (const root of roots) {
    const base = resolve(root);
    if (isInside(full, base)) return full;
  }
  throw new Error(`${path} is outside ${roots.join(" and ")}`);
}
