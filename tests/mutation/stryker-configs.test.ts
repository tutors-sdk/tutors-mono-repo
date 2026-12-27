import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { workspaceAliases } from "../../tools/config/vitest.aliases.ts";
import { REPOSITORY } from "../support/keep-repository.ts";

// The Stryker runs are the Nightly's and the mutation gate's; a path in their configs that names nothing only shows
// there, hours later. These hold the configs to the repository as it is, so the quick gate finds it first.
const STRYKER_CONFIGS = readdirSync(join(REPOSITORY, "tools/config")).filter((name) => /^stryker.*\.json$/.test(name));
const VITEST_CONFIGS = [
  "vitest.config.ts",
  ...readdirSync(join(REPOSITORY, "tools/config"))
    .filter((name) => /^vitest\..*config.*\.ts$/.test(name))
    .map((name) => `tools/config/${name}`)
];

describe("the mutation configs name what exists", () => {
  it("finds the Stryker configs and the Vitest configs", () => {
    expect(STRYKER_CONFIGS).toEqual(expect.arrayContaining(["stryker.config.json", "stryker.nightly.config.json"]));
    expect(VITEST_CONFIGS).toEqual(expect.arrayContaining(["tools/config/vitest.config.mutation.ts", "tools/config/vitest.config.mutation-nightly.ts"]));
  });

  it.each(STRYKER_CONFIGS)("%s runs a Vitest config that exists, and each of its mutate patterns matches a file", (name) => {
    const config = JSON.parse(readFileSync(join(REPOSITORY, "tools/config", name), "utf8")) as { vitest?: { configFile?: string }; mutate: string[] };
    const configFile = config.vitest?.configFile;
    expect(configFile, "vitest.configFile").toBeDefined();
    expect(existsSync(join(REPOSITORY, configFile!)), configFile).toBe(true);
    for (const pattern of config.mutate.filter((p) => !p.startsWith("!"))) {
      expect(globSync(pattern, { cwd: REPOSITORY, exclude: (path) => path.includes("node_modules") }).length, pattern).toBeGreaterThan(0);
    }
  });

  it("every workspace alias points at a file that exists", () => {
    const missing = Object.entries(workspaceAliases).filter(([, target]) => !existsSync(target));
    expect(missing).toEqual([]);
  });

  // A Stryker run is in place: without the guard a mutant can rename the repository's own files (keep-repository.ts).
  it.each(VITEST_CONFIGS)("%s loads the guard that keeps the repository's files", (file) => {
    expect(readFileSync(join(REPOSITORY, file), "utf8")).toContain('"tests/support/keep-repository.ts"');
  });
});
