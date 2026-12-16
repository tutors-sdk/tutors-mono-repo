// Edits the rewrite cannot infer from a path: globs over the old folders, and config files that moved away from the
// root they resolve against. Each is an exact replacement in one file (its path after the move). An edit whose text
// is already in place is skipped, so running the rewrite again changes nothing; one whose text is in neither form is
// reported, for the person running it to look at by hand.

/** A vitest config in tools/config: its paths stay relative to the repository root, as they were at the root. */
const vitestRoot = (file) => [
  { file, from: 'import { defineConfig } from "vitest/config";', to: 'import { resolve } from "node:path";\nimport { defineConfig } from "vitest/config";' },
  { file, from: "\n  test: {\n", to: '\n  test: {\n    // This file is in tools/config; the paths below are from the repository root.\n    root: resolve(__dirname, "../.."),\n' }
];

/** @type {{ file: string, from: string, to: string }[]} */
export const EDITS = [
  {
    file: "pnpm-workspace.yaml",
    from: 'packages:\n  - "packages/jsr/*"\n  - "packages/npm/*"\n  - "packages/svelte/*"\n  - "packages/svelte/utils/*"\n  - "src/apps/*"\n',
    to: 'packages:\n  - "src/apps/*"\n  - "src/apps/cli/npm/*"\n  - "src/course/*"\n  - "src/course/generator/*"\n  - "src/ui/*"\n  - "src/services/*"\n  - "src/services/community/*"\n  - "src/services/identity/*"\n  - "src/platform/*"\n'
  },
  {
    file: "pnpm-workspace.yaml",
    from: "# consumers pinned to a major (e.g. packages/jsr/gen -> npm:js-yaml@^4.1.1)",
    to: "# consumers pinned to a major (e.g. src/course/generator -> npm:js-yaml@^4.1.1)"
  },
  { file: "package.json", from: '"test:mutation": "npx stryker run",', to: '"test:mutation": "npx stryker run tools/config/stryker.config.json",' },
  { file: "package.json", from: '"architecture-report": "depcruise apps packages --config', to: '"architecture-report": "depcruise src --config' },
  {
    file: "tools/scripts/checks/knip.ts",
    from: '[knip, "--no-progress", "--reporter", "json", "--no-exit-code"]',
    to: '[knip, "--config", "tools/config/knip.json", "--no-progress", "--reporter", "json", "--no-exit-code"]'
  },
  { file: "tools/config/vitest.aliases.ts", from: "const root = __dirname;", to: 'const root = resolve(__dirname, "../..");' },
  ...vitestRoot("tools/config/vitest.components.config.ts"),
  ...vitestRoot("tools/config/vitest.config.fuzz.ts"),
  ...vitestRoot("tools/config/vitest.config.mutation.ts"),
  ...vitestRoot("tools/config/vitest.config.mutation-nightly.ts"),
  {
    file: "vitest.config.ts",
    from: 'include: ["packages/*/*/src/**/*.ts", "packages/*/*/*/src/**/*.ts", "src/apps/*/src/**/*.ts"],',
    to: 'include: ["src/*/*/src/**/*.ts", "src/*/*/*/src/**/*.ts"],'
  },
  { file: "tools/config/playwright.e2e-stack.config.ts", from: 'outputDir: "./test-results/e2e-stack",', to: 'outputDir: "../../test-results/e2e-stack",' },
  { file: "tools/config/playwright.e2e-stack.config.ts", from: 'outputFolder: "playwright-report/e2e-stack"', to: 'outputFolder: "../../playwright-report/e2e-stack"' },
  { file: "tools/config/stryker.config.json", from: '"disableTypeChecks": "{packages/**/*.ts,tests/**/*.ts}"', to: '"disableTypeChecks": "{src/**/*.ts,tests/**/*.ts}"' },
  {
    file: "tools/config/stryker.nightly.config.json",
    from: '"packages/*/*/src/**/*.ts",\n    "packages/*/*/*/src/**/*.ts",',
    to: '"src/{course,ui,services,platform}/*/src/**/*.ts",\n    "src/{course,services}/*/*/src/**/*.ts",\n    "src/apps/cli/src/**/*.ts",\n    "src/apps/cli/npm/*/src/**/*.ts",'
  },
  {
    file: "tools/config/stryker.nightly.config.json",
    from: '"disableTypeChecks": "{packages/*/*/src,packages/*/*/*/src}/**/!(*.d|*.test).ts"',
    to: '"disableTypeChecks": "{src/{course,ui,services,platform}/*/src,src/{course,services}/*/*/src,src/apps/cli/src,src/apps/cli/npm/*/src}/**/!(*.d|*.test).ts"'
  },
  {
    file: "eslint.config.mjs",
    from: '"packages/jsr/**",',
    to: '"src/course/{types,model,rules,creation,generator}/**",\n      "src/apps/cli/*.ts",\n      "src/apps/cli/src/**",\n      "src/services/time/**",\n      "src/services/community/realtime/**",\n      "src/platform/identity/**",'
  },
  {
    file: ".dockerignore",
    from: "!patches\n!apps\n!packages\n!scripts\ntools/scripts/*\n",
    to: "!src\n!tools\ntools/*\n!tools/patches\n!tools/scripts\ntools/scripts/*\n"
  },
  // The build context names the folder bare; the rewrite only follows paths with a slash.
  { file: "Dockerfile", from: "COPY patches ./tools/patches", to: "COPY tools/patches ./tools/patches" },
  { file: "operate/observability/compose.yaml", from: "#   cd observability\n", to: "#   cd operate/observability\n" },
  { file: ".prettierignore", from: "\nreports/\n", to: "\nreports/*\n!reports/api/\n" },
  {
    file: ".github/workflows/ci.yml",
    from: "grep -qE '^(packages/jsr/(gen|tutors|tutors-lite|model|types)/|",
    to: "grep -qE '^(src/course/(generator|model|types)/|"
  },
  {
    file: ".github/workflows/ci.yml",
    from: "grep -qE '^(packages/jsr/(course-rules|create|gen|model)/|",
    to: "grep -qE '^(src/course/(rules|creation|model)/|src/course/generator/(src/|[^/]*$)|"
  },
  // The only import paths that change: @tutors/ui-components/learning-objects/{content,layout,structure}/...
  ...["layout", "content", "structure"].map((dir) => ({ file: "src/ui/components/package.json", from: `"./learning-objects/${dir}/*":`, to: `"./${dir}/*":` })),
  { file: ".github/workflows/image-build.yml", from: "      - src/apps/**\n      - packages/**\n", to: "      - src/**\n" },
  // The configs that moved to tools/config are entry files there, as they were at the root.
  { file: "tools/config/knip.json", from: '        "*.config.{ts,js,mjs,cjs}",\n', to: '        "*.config.{ts,js,mjs,cjs}",\n        "tools/config/*.config.{ts,js,mjs,cjs}",\n' },
  { file: "tools/config/knip.json", from: '"src/apps/*": {', to: '"src/apps/{reader,catalogue,live,time,validator}": {' },
  {
    file: "tools/config/knip.json",
    from: '"packages/svelte/*": {',
    to: '"src/{course/quiz,ui/*,services/{course,data,community},services/community/realtime-supabase,services/identity/*,platform/{app-config,runes,i18n,logger,metrics,privacy,rbac,runtime}}": {'
  },
  { file: "tools/config/knip.json", from: '    "packages/svelte/utils/*": {\n      "project": [\n        "src/**/*.{ts,svelte}"\n      ]\n    },\n', to: "" },
  {
    file: "tools/config/knip.json",
    from: '"packages/jsr/*": {',
    to: '"src/{course/{types,model,rules,creation,generator},course/generator/{tutors,tutors-lite},apps/cli,services/time,services/community/realtime,platform/identity}": {'
  },
  { file: "tools/config/knip.json", from: '"packages/npm/*": {', to: '"src/apps/cli/npm/*": {' },
  // The apps read the .env at the repository root, from their own folder: one level further up now.
  // Folders written from the root with a leading slash, or after the contents API's path, that no pattern can tell
  // from a path outside the repository.
  { file: ".github/dependabot.yml", from: '      - "/observability"\n', to: '      - "/operate/observability"\n' },
  { file: ".github/workflows/release-dispatch.yml", all: true, from: "contents/deploy/k8s/", to: "contents/operate/deploy/k8s/" },
  {
    file: ".github/CODEOWNERS",
    from: "# Foundation packages\n/packages/jsr/ @tutors-sdk/maintainers\n\n# Svelte packages\n/packages/svelte/ @tutors-sdk/maintainers\n",
    to: "# Packages, by area\n/src/apps/cli/ @tutors-sdk/maintainers\n/src/course/ @tutors-sdk/maintainers\n/src/ui/ @tutors-sdk/maintainers\n/src/services/ @tutors-sdk/maintainers\n/src/platform/ @tutors-sdk/maintainers\n"
  },
  // Strings that name a folder by a path no pattern can read: a git pathspec, a link written relative to the output.
  {
    file: "tests/architecture/realtime-boundary.test.ts",
    from: '"--", "apps", "packages", ":!**/node_modules/**"',
    to: '"--", "src", ":!**/node_modules/**"'
  },
  {
    file: "tools/scripts/api-surface.ts",
    from: "It is a report generated by [api-surface](../scripts/api-surface.ts).",
    to: "It is a report generated by [api-surface](../../tools/scripts/api-surface.ts)."
  },
  { file: "tests/completeness/completeness.test.ts", from: "[dir](../packages/svelte/runes)", to: "[dir](../src/platform/runes)" },
  // A folder whose name only starts like a package's, to show a changed file is matched by folder, not by prefix.
  { file: "tests/conformance/release-quality.test.ts", from: '"packages/jsr/modelling/x.ts"', to: '"src/course/modelling/x.ts"' },
  // The measurements read every past commit, so the guard scripts are where each commit had them.
  {
    file: "docs/guides/evolution/tools/measure.py",
    from: "re.match(r'tools/scripts/checks/[^/]+\\.ts$',f)",
    // [/] keeps the old path from reading as one to rewrite on a second run.
    to: "re.match(r'(?:tools/)?scripts[/]checks/[^/]+\\.ts$',f)"
  },
  // The apps are a level deeper, so the .env they read from the root is too.
  { file: "tests/conformance/build-identity.test.ts", from: 'expect(options.env).toEqual({ dir: "../.." });', to: 'expect(options.env).toEqual({ dir: "../../.." });' },
  // dependency-cruiser names a cycle from the module it reaches first, and src/platform/rbac now sorts before
  // src/services/identity/connect: the same cycle, reported from its other end.
  {
    file: "tests/architecture/dependency-rules.test.ts",
    from: '["no-cross-package-cycle", "src/services/identity/connect/src/index.ts", "src/platform/rbac/src/index.ts"],',
    to: '["no-cross-package-cycle", "src/platform/rbac/src/index.ts", "src/services/identity/connect/src/index.ts"],'
  },
  // The suite-health fixture repository moved its product code into src/ (FIXTURE_MOVES).
  {
    file: "tests/suite-health/suite-health.test.ts",
    from: '        "uncollected: apps/web/e2e/unmatched.spec.ts",\n        "uncollected: packages/cli/bench/orphan.test.js",\n        "uncollected: packages/lib/src/__tests__/orphan.spec.ts",\n',
    to: '        "uncollected: src/apps/web/e2e/unmatched.spec.ts",\n        "uncollected: src/packages/cli/bench/orphan.test.js",\n        "uncollected: src/packages/lib/src/__tests__/orphan.spec.ts",\n'
  },
  { file: "tests/suite-health/fixtures/runners-root/vitest.config.ts", from: 'coverage: { include: ["packages/**"] }', to: 'coverage: { include: ["src/packages/**"] }' },
  // src/apps also holds the tutors program (src/apps/cli), which is not a SvelteKit app.
  ...[".github/workflows/ci.yml", ".github/workflows/nightly.yml"].map((file) => ({
    file,
    all: true,
    from: 'pnpm -r --filter "./src/apps/**" exec svelte-kit sync',
    to: 'pnpm -r --filter "./src/apps/**" --filter "!./src/apps/cli/**" exec svelte-kit sync'
  })),
  { file: "src/platform/app-config/src/vite.js", from: "envDir: '../../',", to: "envDir: '../../../'," },
  { file: "src/platform/app-config/src/svelte.js", from: "env: { dir: '../..' },", to: "env: { dir: '../../..' }," },
  { file: "tests/architecture/dependency-rules.test.ts", from: 'checkArchitecture(["apps", "packages"], { baseDir', to: 'checkArchitecture(["src"], { baseDir' },
  { file: "tests/architecture/dependency-rules.test.ts", from: 'checkArchitecture(["apps", "packages"]))', to: 'checkArchitecture(["src"]))' },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: '{ name: "foundation", paths: ["packages/jsr/[^/]+", "src/platform/logger", "src/platform/metrics"] },',
    to: '{\n    name: "foundation",\n    paths: [\n      "src/course/(?:types|model|rules|creation|generator)",\n      "src/course/generator/tutors(?:-lite)?",\n      "src/apps/cli",\n      "src/services/time",\n      "src/services/community/realtime",\n      "src/platform/identity",\n      "src/platform/logger",\n      "src/platform/metrics"\n    ]\n  },'
  },
  { file: "tools/config/.dependency-cruiser.cjs", from: '{ name: "apps", paths: ["src/apps/[^/]+"] }', to: '{ name: "apps", paths: ["src/apps/(?!cli/)[^/]+"] }' },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: 'const anyOf = (paths) => `^(${paths.join("|")})/`;\n\n/** A workspace root: apps/x, packages/jsr/x, packages/svelte/utils/x or packages/svelte/x. */\nconst WORKSPACE = "^((?:apps|packages/jsr|packages/svelte/utils|packages/svelte)/[^/]+)/";',
    to: '/** Workspaces inside another workspace\'s folder (src/apps/cli/npm/tutors, src/services/community/realtime, ...): a\n * path in one belongs to it, not to the folder around it. */\nconst NESTED = "(?:npm|tutors|tutors-lite|realtime|realtime-supabase)/";\n\nconst anyOf = (paths) => `^(${paths.map((path) => `${path}(?!/${NESTED})`).join("|")})/`;\n\n/** A workspace root: src/<area>/<package>, or one of the workspaces nested inside another. The npm package of the\n * tutors program (src/apps/cli/npm, packages/npm before the move) bundles the program\'s source, and was never one. */\nconst WORKSPACE =\n  "^(?!src/apps/cli/npm/)(src/course/generator/tutors(?:-lite)?(?=/)|src/services/community/realtime(?:-supabase)?(?=/)|src/services/identity/[^/]+|src/[^/]+/[^/]+)/";\n\n/** Inside the workspace WORKSPACE captured as $1, and not inside a workspace nested in it. */\nconst OWN = `^$1/(?!${NESTED})`;'
  },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: 'from: { path: "^(apps|packages)/", pathNot: "^src/services/identity/sveltekit/" },',
    to: 'from: { path: "^src/", pathNot: "^src/services/identity/sveltekit/" },'
  },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: 'to: { dependencyTypes: ["local"], dependencyTypesNot: ["aliased"], pathNot: "^$1/" }',
    to: 'to: { dependencyTypes: ["local"], dependencyTypesNot: ["aliased"], pathNot: OWN }'
  },
  { file: "tools/config/.dependency-cruiser.cjs", from: 'to: { circular: true, viaSomeNot: "^$1/" }', to: "to: { circular: true, viaSomeNot: OWN }" },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: 'path: "^(packages/svelte|src/apps/[^/]+/src)/",',
    to: "path: `${anyOf(SVELTE)}|^src/apps/(?!cli/)[^/]+/src/`,"
  },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: 'to: { path: "^packages/svelte/(community|connect|data-api|utils/rbac)/" }',
    to: 'to: { path: anyOf(["src/services/community", "src/services/identity/connect", "src/services/data", "src/platform/rbac"]) }'
  },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: "|^(apps|packages/jsr|packages/svelte|packages/svelte/utils)/[^/]+/(build|dist)/|",
    to: "|^(?!src/apps/cli/npm/)(src/course/generator/tutors(?:-lite)?|src/services/community/realtime(?:-supabase)?|src/services/identity/[^/]+|src/[^/]+/[^/]+)/(build|dist)/|"
  },
  {
    file: "tools/config/.dependency-cruiser.cjs",
    from: "const layerRules = ",
    to: '/** The Svelte packages (the folders that were packages/svelte): browser code. */\nconst SVELTE = [\n  "src/course/quiz",\n  "src/ui/[^/]+",\n  "src/services/(?:course|data|community)",\n  "src/services/community/realtime-supabase",\n  "src/services/identity/[^/]+",\n  "src/platform/(?!identity/)[^/]+"\n];\n\nconst layerRules = '
  }
];

/** Apply the edits for one file to its text. */
export function applyEdits(file, text, log = () => {}) {
  let out = text;
  for (const edit of EDITS) {
    if (edit.file !== file) continue;
    const eol = out.includes("\r\n") ? "\r\n" : "\n";
    const from = edit.from.replaceAll("\n", eol);
    const to = edit.to.replaceAll("\n", eol);
    if (edit.all) {
      // Every occurrence; `from` is not part of `to`, so a second run finds nothing to replace.
      if (out.includes(from)) out = out.replaceAll(from, () => to);
      else if (!out.includes(to)) log(`edit: ${file}: the text to replace is not there (changed on this branch?):\n  ${edit.from.split("\n")[0]}`);
      continue;
    }
    if (to && out.includes(to)) continue; // already made
    // A function, so a $ in the new text is not read as a replacement pattern.
    if (out.includes(from)) out = out.replace(from, () => to);
    else if (to) log(`edit: ${file}: the text to replace is not there (changed on this branch?):\n  ${edit.from.split("\n")[0]}`);
  }
  return out;
}
