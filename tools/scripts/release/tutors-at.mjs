// Builds a Tutors generator or program from any tree of the Node packages (the working tree, or a release tag or base
// ref materialised with git archive) into one Node file, so two generators can be run side by side with nothing
// installed in the older tree (tools/scripts/checks/generator-diff.ts; tests/release/scripts/generate-baseline.ts).
// A tree is in either layout (tools/scripts/lib/layout.mjs): src/course/... now, packages/jsr/... up to 18.0.0.
//
//   node tools/scripts/release/tutors-at.mjs <tree> <entry, e.g. src/course/generator/tutors/main.ts> <outfile>
//
// A tree's @tutors/* libraries resolve inside that tree, by the name in each package's package.json (or, for a tree
// from before the npm move, its deno.json). Every npm package resolves from this checkout's installed dependencies.
// Trees from before the npm move (#640) imported through Deno specifiers; those are mapped to the npm package that
// serves the same code, so a base ref or release from the Deno era still builds and runs under Node.
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NODE_PACKAGES, layoutOfTree } from "../lib/layout.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { build } = createRequire(join(REPO_ROOT, "src/apps/cli/npm/tutors/package.json"))("esbuild");

/** Deno-era specifiers -> the npm specifier (or a file here) that serves the same module. */
export const denoEra = {
  "@vento/vento": "ventojs",
  "jsr:@vento/vento@1.14.0/plugins/auto_trim.ts": "ventojs/plugins/auto_trim.js",
  "npm:archiver@^7": join(REPO_ROOT, "tools/scripts/release/archiver7.mjs")
};

/** `npm:js-yaml@^4` -> `js-yaml`; `npm:@scope/name@^1/sub` -> `@scope/name/sub`; anything else unchanged. */
export function npmName(specifier) {
  const npm = /^npm:((?:@[^/]+\/)?[^@/]+)(?:@[^/]+)?(\/.*)?$/.exec(specifier);
  return npm ? npm[1] + (npm[2] ?? "") : specifier;
}

/** The folders of a tree's Node packages: packages/jsr/* in the old layout, their folders under src/ in the new. */
function packageFolders(tree) {
  if (layoutOfTree(tree) === "packages") return readdirSync(join(tree, "packages/jsr")).map((dir) => join(tree, "packages/jsr", dir));
  return NODE_PACKAGES.map((dir) => join(tree, dir)).filter((dir) => existsSync(dir));
}

/** Each @tutors library among a tree's Node packages: its name -> its folder and exports. */
export function librariesIn(tree) {
  const libraries = new Map();
  for (const dir of packageFolders(tree)) {
    for (const manifest of ["package.json", "deno.json"]) {
      const file = join(dir, manifest);
      if (!existsSync(file)) continue;
      const { name, exports } = JSON.parse(readFileSync(file, "utf8"));
      if (!name?.startsWith("@tutors/") || libraries.has(name)) continue;
      libraries.set(name, { dir, exports: typeof exports === "string" ? { ".": exports } : (exports ?? {}) });
    }
  }
  return libraries;
}

/** Where `@tutors/name[/sub]` lives in the tree, or undefined. */
export function resolveLibrary(libraries, specifier) {
  const parts = specifier.split("/");
  const name = parts.slice(0, 2).join("/");
  const library = libraries.get(name);
  if (!library) return undefined;
  const sub = parts.length > 2 ? `./${parts.slice(2).join("/")}` : ".";
  const target = library.exports[sub];
  return target ? join(library.dir, target) : undefined;
}

/** Every folder an npm package of this checkout is installed in, for the bundler to look in. */
function installedPackages() {
  const folders = [join(REPO_ROOT, "node_modules"), join(REPO_ROOT, "src/apps/cli/npm/tutors/node_modules")];
  for (const dir of packageFolders(REPO_ROOT)) if (existsSync(join(dir, "node_modules"))) folders.push(join(dir, "node_modules"));
  return folders;
}

export async function bundleTutorsAt(tree, entry, outfile) {
  const libraries = librariesIn(tree);
  mkdirSync(dirname(outfile), { recursive: true });
  const plugin = {
    name: "tutors-at",
    setup(b) {
      b.onResolve({ filter: /^(@tutors\/|@vento\/vento$|jsr:|npm:)/ }, (args) => {
        if (args.path.startsWith("@tutors/")) {
          const path = resolveLibrary(libraries, args.path);
          return path ? { path } : { errors: [{ text: `${args.path} is not a library in ${tree}` }] };
        }
        const mapped = denoEra[args.path] ?? npmName(args.path);
        if (mapped.startsWith("jsr:")) return { errors: [{ text: `${args.path} has no npm equivalent in tools/scripts/release/tutors-at.mjs` }] };
        if (mapped.startsWith("/")) return { path: mapped };
        return b.resolve(mapped, { kind: args.kind, resolveDir: args.resolveDir });
      });
    }
  };
  await build({
    entryPoints: [resolve(tree, entry)],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    nodePaths: installedPackages(),
    plugins: [plugin],
    legalComments: "none",
    logLevel: "error",
    banner: { js: 'import { createRequire as __tutorsRequire } from "node:module"; const require = __tutorsRequire(import.meta.url);' }
  });
  return outfile;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tree, entry, outfile] = process.argv.slice(2);
  if (!tree || !entry || !outfile) {
    process.stderr.write("Usage: node tools/scripts/release/tutors-at.mjs <tree> <entry> <outfile>\n");
    process.exitCode = 2;
  } else {
    await bundleTutorsAt(resolve(tree), entry, resolve(outfile));
  }
}
