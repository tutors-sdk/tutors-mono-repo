/**
 * The release-please configuration agrees with the repository (docs/RELEASES.md): one version for the product, in
 * the root package.json and every app that carries it, and the `tutors` npm package left on its own line.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../tools/scripts/checks/lib/repo.ts";

type ExtraFile = { type: string; path: string; jsonpath?: string };
type Config = {
  "release-type": string;
  "include-component-in-tag": boolean;
  "include-v-in-tag": boolean;
  "separate-pull-requests": boolean;
  "skip-changelog": boolean;
  "pull-request-title-pattern": string;
  "group-pull-request-title-pattern": string;
  packages: Record<string, { "extra-files"?: ExtraFile[] }>;
};

const json = <T>(path: string): T => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8")) as T;
const config = json<Config>(".github/release-please/config.json");
const manifest = json<Record<string, string>>(".github/release-please/manifest.json");
const root = json<{ version: string }>("package.json");
const byName = (a: string, b: string) => a.localeCompare(b);
const apps = readdirSync(join(REPO_ROOT, "src/apps"))
  .map((app) => `src/apps/${app}/package.json`)
  .filter((path) => existsSync(join(REPO_ROOT, path)));

describe("release-please configuration", () => {
  it("releases the repository as one package, tagged vX.Y.Z", () => {
    expect(Object.keys(config.packages)).toEqual(["."]);
    expect(Object.keys(manifest)).toEqual(["."]);
    expect(config["release-type"]).toBe("node");
    expect(config["include-component-in-tag"]).toBe(false);
    expect(config["include-v-in-tag"]).toBe(true);
  });

  it("starts from the version package.json carries", () => {
    expect(manifest["."]).toBe(root.version);
  });

  it("bumps every app that carries the product version, and nothing else", () => {
    const carried = apps.filter((path) => json<{ version?: string }>(path).version === root.version).sort(byName);
    const bumped = (config.packages["."]!["extra-files"] ?? []).map((file) => {
      expect(file).toMatchObject({ type: "json", jsonpath: "$.version" });
      return file.path;
    });
    expect(bumped.sort(byName)).toEqual(carried);
    // The tutors program keeps its own semver line: courses run `npx tutors@5`.
    expect(bumped).not.toContain("src/apps/cli/package.json");
  });

  it("keeps one release pull request on its component's branch, titled like a Conventional Commit, and leaves CHANGELOG.md to the stamp", () => {
    // True, as release-please defaults for one package: false wraps the notes in <details> and leaves the merged pull request untagged (#734).
    expect(config["separate-pull-requests"]).toBe(true);
    expect(config["skip-changelog"]).toBe(true);
    expect(config["pull-request-title-pattern"]).toBe("chore(release): ${version}");
    expect(config["group-pull-request-title-pattern"]).toBe(config["pull-request-title-pattern"]);
  });

  it("keeps the changelog and claims out of command arguments even when their base64 exceeds 128 KiB", () => {
    const workflow = readFileSync(join(REPO_ROOT, ".github/workflows/release-please.yml"), "utf8");
    expect(workflow).toContain("--rawfile content CHANGELOG.release.md");
    expect(workflow).toContain("--rawfile content .proposal/claims.yaml");
    expect(workflow.match(/content: \(\$content \| @base64\)/g)).toHaveLength(2);
  });

  it("applies the forecast's claims to the release pull request twice a day, after the forecast, and after every rewrite", () => {
    const workflow = readFileSync(join(REPO_ROOT, ".github/workflows/release-please.yml"), "utf8");
    expect(workflow).toContain('- cron: "23 6 * * *"');
    expect(workflow).toContain('- cron: "23 17 * * *"');
    expect(workflow).toMatch(/^ {2}claims:\n/m);
    expect(workflow).toContain("pnpm --silent release:claims:proposal --out .proposal");
    expect(workflow).toContain('gh api -X PUT "repos/$GITHUB_REPOSITORY/contents/release/claims.yaml"');
  });
});
