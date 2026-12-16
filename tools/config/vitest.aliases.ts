import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

/**
 * Module aliases shared by vitest.config.ts and tools/config/vitest.config.fuzz.ts, so both
 * tiers resolve the workspace libraries the same way.
 *
 * The workspace libraries resolve to their source, so the suites test what ships
 * without a build. A few npm imports the libraries share are pinned to one copy,
 * resolved by name from the workspace package that declares it: a git worktree
 * nested inside another checkout would otherwise fall back to that checkout's
 * node_modules.
 */
const root = resolve(__dirname, "../..");
// `createRequire(import.meta.url)` + `require.resolve` is the form knip reads as a use of a root devDependency.
const require = createRequire(import.meta.url);
const fromCourse = createRequire(resolve(root, "src/services/course/package.json"));

const jsYaml = require.resolve("js-yaml");

export const workspaceAliases: Record<string, string> = {
  "@tutors/tutors-model-lib": resolve(root, "src/course/model/src/tutors.ts"),
  "@tutors/tutors-gen-lib": resolve(root, "src/course/generator/src/tutors.ts"),
  // The subpath first: an alias also matches the names under it.
  "@tutors/course-rules/quiz": resolve(root, "src/course/rules/src/quiz/mod.ts"),
  "@tutors/course-rules": resolve(root, "src/course/rules/src/mod.ts"),
  "@tutors/course/validation": resolve(root, "src/services/course/src/validation/check.ts"),
  "@tutors/tutors-time-lib": resolve(root, "src/services/time/src/index.ts"),
  "@tutors/tutors-types": resolve(root, "src/course/types/src/index.ts"),
  "@tutors/community/utils/supabase-client": resolve(root, "src/services/community/src/utils/supabase-client.ts"),
  "@tutors/identity": resolve(root, "src/platform/identity/src/index.ts"),
  "@tutors/realtime": resolve(root, "src/services/community/realtime/src/index.ts"),
  "@tutors/realtime-supabase": resolve(root, "src/services/community/realtime-supabase/src/index.ts"),
  "@tutors/identity-sveltekit/server": resolve(root, "src/services/identity/sveltekit/src/index.server.ts"),
  "@tutors/identity-sveltekit/client": resolve(root, "src/services/identity/sveltekit/src/client.ts"),
  "@tutors/logger": resolve(root, "src/platform/logger/src/index.ts"),
  "@tutors/metrics": resolve(root, "src/platform/metrics/src/index.ts"),
  "@tutors/live-events": resolve(root, "packages/svelte/utils/live-events/src/index.ts"),
  "@tutors/live-store": resolve(root, "packages/svelte/utils/live-store/src/index.ts"),
  "@tutors/runtime": resolve(root, "src/platform/runtime/src/index.ts"),
  "$app/env/public": resolve(root, "tests/support/public-env-stub.ts"),
  "$app/env/private": resolve(root, "tests/support/private-env-stub.ts"),
  "$app/env": resolve(root, "tests/support/sveltekit-stubs.ts"),
  "$app/navigation": resolve(root, "tests/support/sveltekit-stubs.ts"),
  "$app/paths": resolve(root, "tests/support/sveltekit-stubs.ts"),
  "$app/state": resolve(root, "tests/support/sveltekit-stubs.ts"),
  // gen-lib's npm imports, pinned to one copy each across the suites
  "front-matter": require.resolve("front-matter"),
  "js-yaml": jsYaml,
  // gen-lib's Marp renderer; @tutors/course is the workspace package that declares marp-core
  "@marp-team/marp-core": fromCourse.resolve("@marp-team/marp-core")
};

// Fail at config load, naming the alias, rather than as ERR_MODULE_NOT_FOUND deep in a suite.
for (const [name, target] of Object.entries(workspaceAliases)) {
  if (!existsSync(target)) throw new Error(`vitest alias ${name} points at ${target}, which does not exist`);
}
