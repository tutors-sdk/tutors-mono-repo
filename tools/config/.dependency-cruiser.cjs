// Architecture rules for the monorepo (testing runway tier A).
//
// The layers below are the ones the README promises under "Architecture":
// foundation -> core -> feature -> ui-primitives -> ui-navigators ->
// ui-components -> apps, one direction only. A module may import from its own
// layer or any layer beneath it, never from a layer above.
//
// On top of the layers, one coarse rule follows the folders under src/:
// course <- platform <- services <- ui <- apps. Code imports from its own area or
// one to its left (AREAS below).
//
//   pnpm test:runway                 # the gate: fails on new violations or stale baseline entries
//   pnpm architecture-report         # every violation, including the known ones
//
// Negative fixtures for every rule live in tests/architecture/.

/** Workspace directories per layer, lowest first. Keep in step with README.md. */
const LAYERS = [
  {
    name: "foundation",
    paths: [
      "src/course/(?:types|model|rules|creation|generator)",
      "src/course/generator/tutors(?:-lite)?",
      "src/apps/cli",
      "src/services/time",
      "src/services/community/realtime",
      "src/platform/identity",
      "src/platform/logger",
      "src/platform/metrics"
    ]
  },
  {
    name: "core",
    paths: ["src/platform/runes", "src/services/course", "src/services/data", "src/ui/accessibility", "src/platform/i18n"]
  },
  {
    name: "feature",
    paths: [
      "src/ui/themes",
      "src/services/community",
      "src/services/identity/connect",
      "src/services/identity/sveltekit",
      "src/services/community/realtime-supabase",
      "src/platform/rbac",
      "src/platform/privacy",
      "src/ui/tours"
    ]
  },
  { name: "ui-primitives", paths: ["src/ui/primitives"] },
  { name: "ui-navigators", paths: ["src/ui/navigation"] },
  { name: "ui-components", paths: ["src/ui/components"] },
  { name: "apps", paths: ["src/apps/(?!cli/)[^/]+"] }
];

/** Workspaces inside another workspace's folder (src/apps/cli/npm/tutors, src/services/community/realtime, ...): a
 * path in one belongs to it, not to the folder around it. */
const NESTED = "(?:npm|tutors|tutors-lite|realtime|realtime-supabase)/";

const anyOf = (paths) => `^(${paths.map((path) => `${path}(?!/${NESTED})`).join("|")})/`;

/** A workspace root: src/<area>/<package>, or one of the workspaces nested inside another. The npm package of the
 * tutors program (src/apps/cli/npm, packages/npm before the move) bundles the program's source, and was never one. */
const WORKSPACE =
  "^(?!src/apps/cli/npm/)(src/course/generator/tutors(?:-lite)?(?=/)|src/services/community/realtime(?:-supabase)?(?=/)|src/services/identity/[^/]+|src/[^/]+/[^/]+)/";

/** Inside the workspace WORKSPACE captured as $1, and not inside a workspace nested in it. */
const OWN = `^$1/(?!${NESTED})`;

/** The Svelte packages (the folders that were packages/svelte): browser code. */
const SVELTE = [
  "src/course/quiz",
  "src/ui/[^/]+",
  "src/services/(?:course|data|community)",
  "src/services/community/realtime-supabase",
  "src/services/identity/[^/]+",
  "src/platform/(?!identity/)[^/]+"
];

const layerRules = LAYERS.slice(0, -1).map((layer, index) => ({
  name: `layer-${layer.name}`,
  comment: `The ${layer.name} layer must not import from a layer above it (${LAYERS.slice(index + 1)
    .map((l) => l.name)
    .join(", ")}). See the Architecture section of README.md.`,
  severity: "error",
  from: { path: anyOf(layer.paths) },
  to: { path: anyOf(LAYERS.slice(index + 1).flatMap((l) => l.paths)) }
}));

/** The areas under src/, leftmost first. Code may import from its own area or one to its left. See src/README files. */
const AREAS = ["course", "platform", "services", "ui", "apps"];

const areaRules = AREAS.slice(0, -1).map((area, index) => ({
  name: `area-${area}`,
  comment: `src/${area} must not import from an area to its right (${AREAS.slice(index + 1)
    .map((a) => `src/${a}`)
    .join(", ")}): course <- platform <- services <- ui <- apps.`,
  severity: "error",
  from: { path: `^src/${area}/` },
  to: { path: `^src/(${AREAS.slice(index + 1).join("|")})/` }
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    ...layerRules,
    ...areaRules,
    {
      name: "identity-provider-only-in-adapter",
      comment: "Better Auth belongs to the identity adapter; consumers depend on identity contracts.",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/services/identity/sveltekit/" },
      to: { path: "(^|/)(@better-auth/|better-auth(/|$))" }
    },
    {
      name: "identity-contracts-self-contained",
      comment: "Identity contracts import no framework, database, provider or other package.",
      severity: "error",
      from: { path: "^src/platform/identity/" },
      to: { pathNot: "^src/platform/identity/" }
    },
    {
      name: "realtime-contracts-self-contained",
      comment: "The Realtime port imports no framework, broker client or other package; adapters depend on it, not the reverse.",
      severity: "error",
      from: { path: "^src/services/community/realtime/" },
      to: { pathNot: "^src/services/community/realtime/" }
    },
    {
      name: "course-rules-no-file-system",
      comment: "The course validator reads a course only through its FileSystemPort, so the CLI, Studio and the reader's browser wizard run the same rules.",
      severity: "error",
      from: { path: "^src/course/rules/" },
      to: { dependencyTypes: ["core"] }
    },
    {
      name: "identity-no-server-in-browser",
      comment: "Browser entry points cannot reach server adapters or private environment modules, even through a shared barrel.",
      severity: "error",
      from: { path: "(\\.svelte$|\\.client\\.[jt]s$|/\\+(page|layout)\\.[jt]s$|^src/services/identity/sveltekit/src/client\\.ts$)" },
      to: { path: "(\\.server\\.[jt]s$|/server/|\\$env/(static|dynamic)/private|\\$app/env/private|(^|/)(?:better-auth/(?:dist/)?(?:auth/|api/|cookies/|integrations/|index\\.)))", reachable: true }
    },
    {
      name: "no-app-to-app",
      comment: "Apps are deployed separately; share code through a package instead of importing another app.",
      severity: "error",
      from: { path: "^src/apps/([^/]+)/" },
      to: { path: "^src/apps/", pathNot: "^src/apps/$1/" }
    },
    {
      name: "no-cross-workspace-relative-import",
      comment:
        "Import another workspace by its package name (@tutors/...), not by a relative path into its source, so the dependency is declared in package.json and visible to pnpm.",
      severity: "error",
      from: { path: WORKSPACE },
      to: { dependencyTypes: ["local"], dependencyTypesNot: ["aliased"], pathNot: OWN }
    },
    {
      name: "no-database-client-in-browser-code",
      comment:
        "Browser code reaches data through @tutors/data-api (the reader's /api routes), never through the database client, so the database behind it can change without touching a browser package. Exceptions: the anon client factory for Realtime and public reads (src/services/community/src/utils/supabase-client.ts), server-only code, and type-only imports. See docs/guides/SERVER-WRITES.md.",
      severity: "error",
      from: {
        path: `${anyOf(SVELTE)}|^src/apps/(?!cli/)[^/]+/src/`,
        pathNot: "^src/services/community/src/utils/supabase-client\\.ts$|^src/apps/[^/]+/src/(lib/server/|hooks\\.server\\.ts$)|^src/apps/[^/]+/src/routes/.*\\+(server|page\\.server|layout\\.server)\\.ts$"
      },
      to: { path: "@supabase/supabase-js($|/)", dependencyTypesNot: ["type-only"] }
    },
    {
      name: "server-database-client-in-one-factory",
      comment:
        "Server code gets its database client from src/apps/reader/src/lib/server/api/service-client.ts and never builds one, so changing the database client or its role is a one-file change (Rules 0108, 0109). Exceptions: the anon client factory for Realtime and public reads (src/services/community/src/utils/supabase-client.ts), the time library's client, which its host configures with the anon key (src/services/time/src/services/supabase.ts), the browser bundle of the whiteboard's static page (src/apps/reader/whiteboard/scripts/editor.js), and type-only imports. See docs/guides/SERVER-WRITES.md.",
      severity: "error",
      from: {
        path: "^src/",
        pathNot: "^src/apps/reader/src/lib/server/api/service-client\\.ts$|^src/services/community/src/utils/supabase-client\\.ts$|^src/services/time/src/services/supabase\\.ts$|^src/apps/reader/whiteboard/scripts/editor\\.js$"
      },
      to: { path: "@supabase/supabase-js($|/)", dependencyTypesNot: ["type-only"] }
    },
    {
      name: "ui-primitives-no-data-features",
      comment:
        "UI primitives are low-level presentational components: they take users, events and permissions as props or context, and never reach into the data and access packages (community, connect, data-api, rbac) themselves. Theme and tour services stay allowed.",
      severity: "error",
      from: { path: "^src/ui/primitives/" },
      to: { path: anyOf(["src/services/community", "src/services/identity/connect", "src/services/data", "src/platform/rbac"]) }
    },
    {
      name: "tutors-types-self-contained",
      comment:
        "@tutors/tutors-types is the vocabulary every layer shares, so it imports nothing outside its own files: no other workspace, no npm package, no Node built-in (Rule 0130).",
      severity: "error",
      from: { path: "^src/course/types/" },
      to: { pathNot: "^src/course/types/" }
    },
    {
      name: "no-cross-package-cycle",
      comment:
        "A cycle that leaves a workspace and comes back makes the layering meaningless; invert one edge through a seam. Cycles inside one package (a recursive component, for instance) are allowed.",
      severity: "error",
      from: { path: WORKSPACE },
      to: { circular: true, viaSomeNot: OWN }
    }
  ],
  options: {
    // Dependencies are recorded as leaves, never walked: no-database-client-in-browser-code needs the edge.
    doNotFollow: { path: "node_modules" },
    exclude: {
      // Build output of our own workspaces only: a dependency resolves into its own dist/.
      path: "(^|/)(\\.svelte-kit|__tests__|test|tests)/|^(?!src/apps/cli/npm/)(src/course/generator/tutors(?:-lite)?|src/services/community/realtime(?:-supabase)?|src/services/identity/[^/]+|src/[^/]+/[^/]+)/(build|dist)/|\\.(test|spec)\\.ts$"
    },
    tsPreCompilationDeps: true,
    // Workspace packages resolve through node_modules symlinks to their source.
    preserveSymlinks: false,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["svelte", "import", "types", "default"],
      mainFields: ["svelte", "module", "main", "types"],
      extensions: [".ts", ".js", ".svelte", ".d.ts", ".json"]
    },
    reporterOptions: {
      text: { highlightFocused: true }
    }
  }
};
