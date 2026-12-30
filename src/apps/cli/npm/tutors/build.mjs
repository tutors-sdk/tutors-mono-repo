// Bundles the one `tutors` program for npm (Rule 0804) and, with --standalone, for the release programs (Rule 0778).
//
//   node build.mjs                  dist/tutors.mjs (exports runTutors) and dist/bin.mjs (the `tutors` command)
//   node build.mjs --standalone F   F: one file with every package compiled in, for a Node single executable
//
// The Tutors libraries the program is made of are workspace packages, not packages on npm, so they are compiled in.
// For npm every other package stays an import and is installed from the package's own dependencies, so
// package.json "dependencies" must name each one: the build fails when the bundle imports a package that is not
// declared, or a declared one is never imported (but see `held`).
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, "../../src/run.ts");

/** The npm package a bare import belongs to: `@scope/name/sub` -> `@scope/name`, `name/sub` -> `name`. */
export function packageOf(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Whether the npm bundle compiles an import in (a Tutors library, a relative or absolute path) or leaves it to npm. */
export function compiledIn(specifier) {
  return specifier.startsWith("@tutors/") || specifier.startsWith(".") || isAbsolute(specifier);
}

/**
 * Declared without being imported, to hold a package that a dependency asks for by range. npm reads no lockfile and
 * no pnpm override for people who install `tutors`, so this is the only place that can.
 * marpit 3.2.4 moved to markdown-it 15.3, which has no utils.assign; marp-core 4 calls it, and `tutors build` crashed.
 * Goes when marp-core works with the newer marpit.
 */
const held = new Set(["@marp-team/marpit"]);

/** By UTF-16 code unit, the order sort() gives strings with no compare function: package names in a stable order. */
function byCodeUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

const npmPackagesStayImports = {
  name: "npm-packages-stay-imports",
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === "entry-point" || compiledIn(args.path)) return undefined;
      return { path: args.path, external: true };
    });
  }
};

const common = {
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  metafile: true,
  legalComments: "none",
  logLevel: "warning"
};

const bin = `#!/usr/bin/env node
import { runTutors } from "./tutors.mjs";

process.exitCode = await runTutors(process.argv.slice(2));
`;

/**
 * Bundles the program into `outdir` and returns what package.json gets wrong: packages the bundle imports that
 * "dependencies" does not name (npm would install without them), and names it lists that nothing imports.
 */
export async function bundle(outdir = resolve(here, "dist")) {
  const pkg = JSON.parse(readFileSync(resolve(here, "package.json"), "utf8"));
  mkdirSync(outdir, { recursive: true });
  const result = await build({ ...common, outfile: resolve(outdir, "tutors.mjs"), plugins: [npmPackagesStayImports] });
  writeFileSync(resolve(outdir, "bin.mjs"), bin);
  const imported = new Set();
  for (const output of Object.values(result.metafile.outputs)) {
    for (const i of output.imports) if (i.external && !i.path.startsWith("node:")) imported.add(packageOf(i.path));
  }
  const declared = new Set(Object.keys(pkg.dependencies ?? {}));
  return {
    imported: [...imported].sort(byCodeUnit),
    missing: [...imported].filter((name) => !declared.has(name)).sort(byCodeUnit),
    unused: [...declared].filter((name) => !imported.has(name) && !held.has(name)).sort(byCodeUnit)
  };
}

/**
 * The files the npm bundle compiles in, repository-relative with forward slashes: esbuild's own input graph (its
 * metafile), so a Tutors library under src/course or src/platform counts exactly when the program imports it.
 * Nothing is written. tools/scripts/checks/tutors-cli-version.ts intersects these with a pull request's diff.
 */
export async function bundleInputs(root = resolve(here, "../../../../..")) {
  const result = await build({ ...common, absWorkingDir: root, write: false, outfile: resolve(root, ".tutors-inputs/tutors.mjs"), plugins: [npmPackagesStayImports] });
  return Object.keys(result.metafile.inputs)
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => !path.startsWith("node_modules/") && !path.includes("/node_modules/"))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * One file with every package compiled in and the command line run on load: what a Node single executable carries,
 * since an executable's main script can import only Node's built-in modules.
 */
export async function standalone(outfile) {
  mkdirSync(dirname(outfile), { recursive: true });
  const main = resolve(here, "src/standalone.mjs");
  // createRequire: a CommonJS package compiled into an ES module still calls require() for Node's built-ins.
  await build({
    ...common,
    entryPoints: [main],
    outfile,
    banner: { js: 'import { createRequire as __tutorsRequire } from "node:module"; const require = __tutorsRequire(import.meta.url);' }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--standalone");
  if (at !== -1) {
    await standalone(resolve(process.argv[at + 1]));
  } else {
    const { missing, unused } = await bundle();
    const problems = [];
    if (missing.length) problems.push(`the bundle imports packages package.json does not declare: ${missing.join(", ")}`);
    if (unused.length) problems.push(`package.json declares packages the bundle never imports: ${unused.join(", ")}`);
    if (problems.length) {
      process.stderr.write(`tutors build.mjs: ${problems.join("; ")}\n`);
      process.exitCode = 1;
    }
  }
}
