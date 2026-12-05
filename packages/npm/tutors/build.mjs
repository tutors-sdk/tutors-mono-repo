// Bundles the one `tutors` program into dist/tutors.mjs for npm (Rule 0804).
//
// The workspace libraries it is made of (the generator, tutors-lite, tutors-create, course-rules, the model)
// are bundled in, because they are source in this repository rather than packages on npm. Every other import
// stays an import and is resolved from the npm package's own dependencies, so package.json "dependencies"
// must name each one: `node build.mjs` fails when the bundle imports a package that is not declared.
// The Deno-only specifiers these libraries still carry (`npm:x@^n`, `jsr:@vento/vento@...`) are rewritten to
// the npm package that serves the same code.
import { build } from "esbuild";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const jsr = resolve(here, "../../jsr");

/** Workspace specifiers -> the source file that serves them. A subpath is listed before its parent. */
export const workspace = {
  "@tutors/tutors": resolve(jsr, "tutors/main.ts"),
  "@tutors/tutors-lite": resolve(jsr, "tutors-lite/main.ts"),
  "@tutors/tutors-create/validate": resolve(jsr, "create/src/validate-cli.ts"),
  "@tutors/tutors-create/import": resolve(jsr, "create/src/import-cli.ts"),
  "@tutors/tutors-create/rewire": resolve(jsr, "create/src/rewire-cli.ts"),
  "@tutors/tutors-create/pattern": resolve(jsr, "create/src/pattern-cli.ts"),
  "@tutors/tutors-create/cli": resolve(jsr, "create/src/cli.ts"),
  "@tutors/tutors-gen-lib": resolve(jsr, "gen/src/tutors.ts"),
  "@tutors/tutors-model-lib": resolve(jsr, "model/src/tutors.ts"),
  "@tutors/course-rules/quiz": resolve(jsr, "course-rules/src/quiz/mod.ts"),
  "@tutors/course-rules": resolve(jsr, "course-rules/src/mod.ts")
};

/** Deno specifiers bundled from a file in this package instead (see the file for why). */
export const adapters = {
  "npm:archiver@^7": resolve(here, "src/archiver.mjs")
};

/** Deno specifiers -> the npm specifier that serves the same module. */
export const denoToNpm = {
  "@vento/vento": "ventojs",
  "jsr:@vento/vento@1.14.0/plugins/auto_trim.ts": "ventojs/plugins/auto_trim.js"
};

/** The npm package a bare import belongs to: `@scope/name/sub` -> `@scope/name`, `name/sub` -> `name`. */
export function packageOf(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/**
 * How the bundle treats one bare import: `{ bundle: path }` for a Tutors library compiled in, `{ external: name }`
 * for a package npm installs beside it, or `{ error }` for a Deno-only specifier with no npm equivalent here.
 */
export function resolveImport(spec) {
  if (spec.startsWith("node:")) return { external: spec };
  if (spec in workspace) return { bundle: workspace[spec] };
  if (spec in adapters) return { bundle: adapters[spec] };
  if (spec in denoToNpm) return { external: denoToNpm[spec] };
  // npm:js-yaml@^4 -> js-yaml; npm:@scope/name@^1/sub -> @scope/name/sub
  const npm = /^npm:((?:@[^/]+\/)?[^@/]+)(?:@[^/]+)?(\/.*)?$/.exec(spec);
  if (npm) return { external: npm[1] + (npm[2] ?? "") };
  if (spec.startsWith("jsr:") || spec.startsWith("@tutors/")) {
    return { error: `${spec} has no npm equivalent; add it to workspace or denoToNpm in packages/npm/tutors/build.mjs` };
  }
  return { external: spec };
}

const resolver = {
  name: "tutors-workspace",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      // The filter also matches a Windows absolute path (D:\\...), the entry point's included: leave paths to esbuild.
      if (args.kind === "entry-point" || isAbsolute(args.path)) return undefined;
      const how = resolveImport(args.path);
      if (how.error) return { errors: [{ text: how.error }] };
      return how.bundle ? { path: how.bundle } : { path: how.external, external: true };
    });
  }
};

/**
 * Bundles the program into `outfile` and returns what package.json gets wrong: packages the bundle imports that
 * "dependencies" does not name (npm would install without them), and names it lists that nothing imports.
 */
export async function bundle(outfile = resolve(here, "dist/tutors.mjs")) {
  const pkg = JSON.parse(readFileSync(resolve(here, "package.json"), "utf8"));
  mkdirSync(dirname(outfile), { recursive: true });
  const result = await build({
    entryPoints: [resolve(jsr, "tutors-cli/main.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    plugins: [resolver],
    // Node has no global prompt(); tutors create asks its questions with it.
    inject: [resolve(here, "src/prompt.mjs")],
    metafile: true,
    legalComments: "none",
    banner: { js: "#!/usr/bin/env node" },
    logLevel: "warning"
  });
  const imported = new Set();
  for (const output of Object.values(result.metafile.outputs)) {
    for (const i of output.imports) if (i.external && !i.path.startsWith("node:")) imported.add(packageOf(i.path));
  }
  const declared = new Set(Object.keys(pkg.dependencies ?? {}));
  return {
    imported: [...imported].sort(),
    missing: [...imported].filter((name) => !declared.has(name)).sort(),
    unused: [...declared].filter((name) => !imported.has(name)).sort()
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { missing, unused } = await bundle();
  const problems = [];
  if (missing.length) problems.push(`the bundle imports packages package.json does not declare: ${missing.join(", ")}`);
  if (unused.length) problems.push(`package.json declares packages the bundle never imports: ${unused.join(", ")}`);
  if (problems.length) {
    process.stderr.write(`tutors build.mjs: ${problems.join("; ")}\n`);
    process.exitCode = 1;
  }
}
