import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { checkArchitecture, formatViolation } from "../../tools/scripts/checks/architecture.ts";
import { describeRatchet, ratchet } from "../../tools/scripts/checks/lib/ratchet.ts";
import { REPO_ROOT, readBaseline } from "../../tools/scripts/checks/lib/repo.ts";

const FIXTURE = resolve(__dirname, "fixtures/workspace");
const fixture = (path: string) => resolve(FIXTURE, path);

/** Stand-ins for the workspace package names the fixture files import. */
const FIXTURE_ALIASES = {
  "@tutors/tutors-model-lib": fixture("src/course/model/src/index.ts"),
  "@tutors/logger": fixture("src/platform/logger/src/index.ts"),
  "@tutors/runes": fixture("src/platform/runes/src/index.ts"),
  "@tutors/themes": fixture("src/ui/themes/src/index.ts"),
  "@tutors/connect": fixture("src/services/identity/connect/src/index.ts"),
  "better-auth": fixture("external/better-auth/index.ts"),
  "@sveltejs/kit": fixture("external/sveltekit.ts"),
  "@supabase/supabase-js": fixture("external/@supabase/supabase-js/index.ts"),
  "$app/env/private": fixture("external/$app/env/private.ts"),
  "$env/dynamic/private": fixture("external/$env/dynamic/private.ts"),
  "@tutors/identity-sveltekit/server": fixture("src/services/identity/sveltekit/src/index.server.ts"),
  "@tutors/rbac": fixture("src/platform/rbac/src/index.ts"),
  "@tutors/ui-primitives": fixture("src/ui/primitives/src/index.ts"),
  "@tutors/ui-navigators": fixture("src/ui/navigation/src/index.ts"),
  "@tutors/ui-components": fixture("src/ui/components/src/index.ts"),
  "tutors-catalogue": fixture("src/apps/catalogue/src/lib/page.ts")
};

const BASELINE = "tests/architecture/known-violations.txt";

describe("architecture rules (runway tier A)", () => {
  describe("negative fixtures", () => {
    let violations: string[] = [];

    beforeAll(async () => {
      const found = await checkArchitecture(["src"], { baseDir: FIXTURE, alias: FIXTURE_ALIASES });
      violations = found.map(formatViolation);
    }, 60_000);

    it.each([
      ["identity-provider-only-in-adapter", "src/apps/reader/src/lib/provider.ts", "external/better-auth/index.ts"],
      ["identity-provider-only-in-adapter", "src/services/identity/connect/src/provider.ts", "external/better-auth/index.ts"],
      ["identity-contracts-self-contained", "src/platform/identity/src/framework.ts", "external/sveltekit.ts"],
      ["identity-contracts-self-contained", "src/platform/identity/src/database.ts", "external/@supabase/supabase-js/index.ts"],
      ["realtime-contracts-self-contained", "src/services/community/realtime/src/broker.ts", "external/@supabase/supabase-js/index.ts"],
      ["identity-no-server-in-browser", "src/apps/reader/src/lib/leak.client.ts", "src/services/identity/sveltekit/src/index.server.ts"],
      ["identity-no-server-in-browser", "src/apps/reader/src/lib/Leak.svelte", "src/services/identity/sveltekit/src/index.server.ts"],
      ["identity-no-server-in-browser", "src/apps/reader/src/lib/secret.client.ts", "external/$env/dynamic/private.ts"],
      ["identity-no-server-in-browser", "src/apps/reader/src/lib/kit3-env.client.ts", "external/$app/env/private.ts"],
      ["identity-no-server-in-browser", "src/services/identity/sveltekit/src/better-auth.client.ts", "external/better-auth/index.ts"],
      ["layer-foundation", "src/course/model/src/reaches-up.ts", "src/platform/runes/src/index.ts"],
      ["layer-core", "src/services/course/src/tree.ts", "src/ui/themes/src/index.ts"],
      ["layer-feature", "src/ui/themes/src/reaches-up.ts", "src/ui/primitives/src/index.ts"],
      ["layer-ui-primitives", "src/ui/primitives/src/reaches-up.ts", "src/ui/navigation/src/index.ts"],
      ["ui-primitives-no-data-features", "src/ui/primitives/src/reaches-data.ts", "src/platform/rbac/src/index.ts"],
      ["tutors-types-self-contained", "src/course/types/src/reaches-out.ts", "src/course/model/src/index.ts"],
      ["layer-ui-navigators", "src/ui/navigation/src/index.ts", "src/ui/components/src/index.ts"],
      ["layer-ui-components", "src/ui/components/src/reaches-up.ts", "src/apps/catalogue/src/lib/page.ts"],
      ["no-app-to-app", "src/apps/reader/src/lib/borrowed.ts", "src/apps/catalogue/src/lib/page.ts"],
      ["no-cross-workspace-relative-import", "src/apps/reader/src/lib/borrowed.ts", "src/apps/catalogue/src/lib/page.ts"],
      ["no-cross-workspace-relative-import", "src/services/community/src/relative.ts", "src/platform/runes/src/index.ts"],
      ["no-cross-package-cycle", "src/platform/rbac/src/index.ts", "src/services/identity/connect/src/index.ts"],
      ["no-database-client-in-browser-code", "src/services/identity/connect/src/direct-db.ts", "external/@supabase/supabase-js/index.ts"],
      ["server-database-client-in-one-factory", "src/apps/reader/src/lib/server/own-client.ts", "external/@supabase/supabase-js/index.ts"],
      ["area-course", "src/course/model/src/reaches-up.ts", "src/platform/runes/src/index.ts"],
      ["area-platform", "src/platform/rbac/src/reaches-right.ts", "src/services/identity/connect/src/index.ts"],
      ["area-platform", "src/platform/rbac/src/index.ts", "src/services/identity/connect/src/index.ts"],
      ["area-services", "src/services/course/src/tree.ts", "src/ui/themes/src/index.ts"],
      ["area-ui", "src/ui/components/src/reaches-up.ts", "src/apps/catalogue/src/lib/page.ts"]
    ])("%s catches %s -> %s", (rule, from, to) => {
      expect(violations).toContain(`${rule}: ${from} -> ${to}`);
    });

    it("does not flag downward imports or a cycle inside one package", () => {
      const cleanSources = [
        "src/course/model/src/index.ts",
        "src/course/types/src/index.ts",
        "src/platform/runes/src/index.ts",
        "src/ui/themes/src/index.ts",
        "src/ui/primitives/src/index.ts",
        "src/ui/components/src/tree/Node.ts",
        "src/ui/components/src/tree/Children.ts",
        "src/apps/catalogue/src/lib/page.ts",
        "src/services/community/src/utils/supabase-client.ts",
        "src/apps/reader/src/lib/server/api/service-client.ts",
        "src/services/course/src/reads-left.ts",
        "src/services/identity/sveltekit/src/index.server.ts"
      ];
      const falsePositives = violations.filter((line) => cleanSources.some((source) => line.includes(`: ${source} -> `)));
      expect(falsePositives).toEqual([]);
    });
  });

  it("the repo adds no violations beyond the baseline, and the baseline has no stale entries", async () => {
    const current = (await checkArchitecture(["src"])).map(formatViolation);
    const result = ratchet(current, readBaseline(resolve(REPO_ROOT, BASELINE)));
    expect(result, describeRatchet("dependency-cruiser", BASELINE, result)).toEqual({ added: [], stale: [] });
  }, 120_000);
});

/**
 * dependency-cruiser reads a .svelte file after the Svelte compiler has stripped its type-only
 * imports, so `import type { X } from "@tutors/community"` in a primitive is invisible to the rule
 * above. This reads the source instead, so a type import cannot cross the same line unseen.
 */
describe("ui-primitives import no data or access package, not even a type", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? sources(join(dir, e.name)) : /\.(svelte|ts)$/.test(e.name) ? [join(dir, e.name)] : []
    );

  it("names no @tutors/community, @tutors/connect or @tutors/rbac import beyond the baseline", () => {
    const baseline = readBaseline(resolve(REPO_ROOT, BASELINE)).filter(line => line.startsWith("ui-primitives-no-data-features:"));
    const found = sources(resolve(REPO_ROOT, "src/ui/primitives/src")).flatMap(file =>
      [...readFileSync(file, "utf8").matchAll(/^\s*import\s[^;]*?from\s+"@tutors\/(community|connect|rbac)"/gm)].map(
        m => `${relative(REPO_ROOT, file)} -> @tutors/${m[1]}`
      )
    );
    // A baseline line names the file and the package's directory, so an edge is listed only when both match.
    const packageDir = { community: "src/services/community/", connect: "src/services/identity/connect/", rbac: "src/platform/rbac/" };
    const listed = (edge: string) => {
      const [from, to] = edge.split(" -> ") as [string, string];
      const dir = packageDir[to.replace("@tutors/", "") as keyof typeof packageDir];
      return baseline.some(line => line.includes(`: ${from} -> ${dir}`));
    };
    const unlisted = found.filter(edge => !listed(edge));
    expect(unlisted).toEqual([]);
  });
});
