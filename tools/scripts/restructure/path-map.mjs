// The path map of the move to the rung 10 layout (docs/REPO-RESTRUCTURE.md): every old path -> its new path.
//
// Keep this file when the restructure program is deleted: tools that read an older release by git ref
// (tools/scripts/lib/layout.mjs) use it to find their way around the old layout.

/** Package moves under src/, old -> new. The architecture fixtures mirror these (FIXTURE_ROOT). */
export const SOURCE_MOVES = [
  ["apps/reader", "src/apps/reader"],
  ["apps/catalogue", "src/apps/catalogue"],
  ["apps/live", "src/apps/live"],
  ["apps/time", "src/apps/time"],
  ["apps/validator", "src/apps/validator"],
  ["packages/jsr/tutors-cli", "src/apps/cli"],
  ["packages/npm/tutors", "src/apps/cli/npm/tutors"],
  ["packages/jsr/types", "src/course/types"],
  ["packages/jsr/model", "src/course/model"],
  ["packages/jsr/course-rules", "src/course/rules"],
  ["packages/jsr/create", "src/course/creation"],
  ["packages/jsr/gen", "src/course/generator"],
  ["packages/jsr/tutors", "src/course/generator/tutors"],
  ["packages/jsr/tutors-lite", "src/course/generator/tutors-lite"],
  ["packages/svelte/quiz", "src/course/quiz"],
  ["packages/svelte/ui-primitives", "src/ui/primitives"],
  ["packages/svelte/ui-components", "src/ui/components"],
  ["packages/svelte/ui-navigators", "src/ui/navigation"],
  ["packages/svelte/themes", "src/ui/themes"],
  ["packages/svelte/utils/a11y", "src/ui/accessibility"],
  ["packages/svelte/utils/tour", "src/ui/tours"],
  ["packages/svelte/course", "src/services/course"],
  ["packages/svelte/data-api", "src/services/data"],
  ["packages/jsr/time", "src/services/time"],
  ["packages/svelte/community", "src/services/community"],
  // Added on the lecturer feedback branch (#497), which predates the move.
  ["packages/svelte/utils/feedback", "src/services/feedback"],
  ["packages/jsr/realtime", "src/services/community/realtime"],
  ["packages/svelte/realtime-supabase", "src/services/community/realtime-supabase"],
  ["packages/svelte/connect", "src/services/identity/connect"],
  // Added on a branch that predates the move (learning insights, #499); no release had them in packages/.
  ["packages/svelte/utils/feedback", "src/services/feedback"],
  ["packages/svelte/utils/insights", "src/services/insights"],
  ["packages/svelte/identity-sveltekit", "src/services/identity/sveltekit"],
  ["packages/jsr/identity", "src/platform/identity"],
  ["packages/svelte/app-config", "src/platform/app-config"],
  ["packages/svelte/runes", "src/platform/runes"],
  ["packages/svelte/utils/i18n", "src/platform/i18n"],
  ["packages/svelte/utils/logger", "src/platform/logger"],
  ["packages/svelte/utils/metrics", "src/platform/metrics"],
  ["packages/svelte/utils/privacy", "src/platform/privacy"],
  ["packages/svelte/utils/rbac", "src/platform/rbac"],
  ["packages/svelte/utils/runtime", "src/platform/runtime"],
  // Inside @tutors/ui-components, as in rung 10: the only change to an import path.
  ["packages/svelte/ui-components/src/learning-objects/content", "src/ui/components/src/content"],
  ["packages/svelte/ui-components/src/learning-objects/layout", "src/ui/components/src/layout"],
  ["packages/svelte/ui-components/src/learning-objects/structure", "src/ui/components/src/structure"],
  ["packages/svelte/ui-components/src/quiz", "src/ui/components/src/content/quiz"],
  // An app added on a branch that predates the move still lands beside the others.
  ["apps", "src/apps"]
];

/** The negative fixtures of the dependency rules mirror the workspace layout below this folder. */
export const FIXTURE_ROOT = "tests/architecture/fixtures/workspace";

/** Everything else that leaves the root, old -> new. */
export const ROOT_MOVES = [
  ["scripts", "tools/scripts"],
  ["patches", "tools/patches"],
  ["packages/jsr-forward", "tools/jsr-forward"],
  ["stryker.config.json", "tools/config/stryker.config.json"],
  ["stryker.nightly.config.json", "tools/config/stryker.nightly.config.json"],
  ["knip.json", "tools/config/knip.json"],
  [".dependency-cruiser.cjs", "tools/config/.dependency-cruiser.cjs"],
  ["playwright.e2e-stack.config.ts", "tools/config/playwright.e2e-stack.config.ts"],
  ["vitest.aliases.ts", "tools/config/vitest.aliases.ts"],
  ["vitest.components.config.ts", "tools/config/vitest.components.config.ts"],
  ["vitest.config.fuzz.ts", "tools/config/vitest.config.fuzz.ts"],
  ["vitest.config.mutation.ts", "tools/config/vitest.config.mutation.ts"],
  ["vitest.config.mutation-nightly.ts", "tools/config/vitest.config.mutation-nightly.ts"],
  ["deploy", "operate/deploy"],
  ["observability", "operate/observability"],
  ["supabase", "operate/supabase"],
  ["etc", "reports/api"],
  ["guides", "docs/guides"],
  ["ARCHITECTURE.md", "docs/ARCHITECTURE.md"],
  ["DESIGN.md", "docs/DESIGN.md"],
  ["SECURITY.md", ".github/SECURITY.md"],
  ["CODE_OF_CONDUCT.md", ".github/CODE_OF_CONDUCT.md"]
];

/** Test fixtures that are small repositories, laid out as this one is: their product code moves into src/ too. */
export const FIXTURE_MOVES = [
  ["tests/suite-health/fixtures/ears-audit/root/apps", "tests/suite-health/fixtures/ears-audit/root/src/apps"],
  ["tests/suite-health/fixtures/runners-root/apps", "tests/suite-health/fixtures/runners-root/src/apps"],
  ["tests/suite-health/fixtures/runners-root/packages", "tests/suite-health/fixtures/runners-root/src/packages"]
];

/** Every move, old -> new. Longer (more specific) old paths win, so order does not matter. */
export const MOVES = [...SOURCE_MOVES, ...SOURCE_MOVES.map(([from, to]) => [`${FIXTURE_ROOT}/${from}`, `${FIXTURE_ROOT}/${to}`]), ...FIXTURE_MOVES, ...ROOT_MOVES];

const byLength = (index) => [...MOVES].sort((a, b) => b[index].length - a[index].length);
const FORWARD = byLength(0);
const BACKWARD = byLength(1);

const under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);

/** Where an old path lives now. A path no move touches is returned unchanged. */
export function toNew(path) {
  for (const [from, to] of FORWARD) if (under(path, from)) return to + path.slice(from.length);
  return path;
}

/** Where a path of the new layout lived before the move. A path no move touches is returned unchanged. */
export function toOld(path) {
  for (const [from, to] of BACKWARD) if (under(path, to)) return from + path.slice(to.length);
  return path;
}

/** True when the old path is one the move takes somewhere else. */
export const moves = (path) => toNew(path) !== path;
