// The tools that read this repository at a git ref compare a release from before the move to src/ (18.0.0 and every
// release before it) with a commit after it. Each reads both layouts the same way: these tests hold them to what they
// did with the old layout, using the 18.0.0 rules as the reference.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { byCodeUnit } from "../../tools/scripts/lib/order.mjs";
import { requiredHints } from "../../tools/scripts/checks/changelog-hint.ts";
import { trackedFiles } from "../../tools/scripts/checks/completeness.ts";
import { sectionOf } from "../../tools/scripts/release-changelog.ts";
import { readOverlayPin } from "../../tools/scripts/release-harness.ts";
import { librariesIn } from "../../tools/scripts/release/tutors-at.mjs";
import { SOURCE_MOVES, toNew, toOld } from "../../tools/scripts/restructure/path-map.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "two-layouts-"));
  dirs.push(dir);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

/** Every package folder before the move, and a few root folders, each with a file in it. */
const OLD_PATHS = [
  ...SOURCE_MOVES.map(([from]) => from),
  "packages/jsr-forward/tutors",
  "deploy/k8s",
  "observability/grafana",
  "supabase/migrations",
  "etc",
  "scripts/checks",
  "guides/testing"
].flatMap((dir) => [`${dir}/package.json`, `${dir}/src/index.ts`, `${dir}/README.md`]);

describe("the changelog's sections", () => {
  // release-changelog.ts at 18.0.0.
  const SECTION_AT_18: [RegExp, string][] = [
    [/^apps\/reader\//, "Reader"],
    [/^apps\/live\//, "Live"],
    [/^apps\/catalogue\//, "Catalogue"],
    [/^apps\/time\//, "Time"],
    [/^packages\/svelte\//, "Reader"],
    [/^packages\/jsr\//, "Shared Packages"],
    [
      /^(deploy|observability|supabase|etc)\/|^Dockerfile$|^compose\.yaml$|^\.github\/workflows\/(image-build|deploy|release-dispatch|release-harness-report)\.yml$/,
      "Infrastructure"
    ]
  ];
  const sectionAt18 = (path: string) => SECTION_AT_18.find(([pattern]) => pattern.test(path))?.[1] ?? "Development";

  it("files a path where 18.0.0 filed it, whichever layout names it", () => {
    for (const path of OLD_PATHS) {
      expect(sectionOf(path), path).toBe(sectionAt18(path));
      expect(sectionOf(toNew(path)), toNew(path)).toBe(sectionAt18(path));
    }
  });
});

describe("the changelog hint", () => {
  // Every package.json and source file of the repository, in the layout 18.0.0 had. A package added since the move has
  // no path in that layout, so 18.0.0 has no rule for it to be held to.
  const addedSince = (file: string) => file.startsWith("src/") && toOld(file) === file;
  const tracked = trackedFiles().filter((file) => !file.includes("/fixtures/") && !addedSince(file));
  const manifests = tracked.filter((file) => file.endsWith("/package.json")).map(toOld);
  const sources = tracked.filter((file) => /\/src\/.+\.(ts|js|svelte)$/.test(file)).map(toOld);

  // changelog-hint.ts at 18.0.0.
  const MANIFEST_AT_18 = /^(apps\/[^/]+|packages\/.+)\/package\.json$/;
  const SOURCE_AT_18 = /^(apps\/[^/]+|packages\/.+)\/src\/.+\.(ts|js|svelte)$/;

  it("asks for an SBOM for a changed dependency in a package.json 18.0.0 would have read, in either layout", () => {
    expect(manifests.length).toBeGreaterThan(30);
    for (const path of manifests) {
      const change = (p: string) => ({ path: p, before: '{"dependencies":{"a":"1"}}', after: '{"dependencies":{"a":"2"}}' });
      const wanted = MANIFEST_AT_18.test(path) ? ["sbom"] : [];
      expect(
        requiredHints([change(path)]).map((r) => r.artefact),
        path
      ).toEqual(wanted);
      expect(
        requiredHints([change(toNew(path))]).map((r) => r.artefact),
        toNew(path)
      ).toEqual(wanted);
    }
  });

  it("asks for the logs hint for a new error log in source 18.0.0 would have read, in either layout", () => {
    expect(sources.length).toBeGreaterThan(400);
    for (const path of sources) {
      const change = (p: string) => ({ path: p, before: "", after: 'log.error("the course could not be read");\n' });
      const wanted = SOURCE_AT_18.test(path);
      expect(
        requiredHints([change(path)]).some((r) => r.artefact === "logs"),
        path
      ).toBe(wanted);
      expect(
        requiredHints([change(toNew(path))]).some((r) => r.artefact === "logs"),
        toNew(path)
      ).toBe(wanted);
    }
  });
});

describe("building a generator from a tree", () => {
  const manifest = (name: string) => JSON.stringify({ name, exports: { ".": "./src/index.ts" } });

  it("finds the same libraries in a tree from before the move and after it", () => {
    const old = librariesIn(tree({ "packages/jsr/model/package.json": manifest("@tutors/tutors-model-lib"), "packages/jsr/gen/package.json": manifest("@tutors/tutors-gen-lib") }));
    const now = librariesIn(
      tree({ "src/course/model/package.json": manifest("@tutors/tutors-model-lib"), "src/course/generator/package.json": manifest("@tutors/tutors-gen-lib") })
    );
    expect([...old.keys()].sort(byCodeUnit)).toEqual(["@tutors/tutors-gen-lib", "@tutors/tutors-model-lib"]);
    expect([...now.keys()].sort(byCodeUnit)).toEqual([...old.keys()].sort(byCodeUnit));
    expect(now.get("@tutors/tutors-model-lib")!.dir.replaceAll("\\", "/")).toMatch(/\/src\/course\/model$/);
  });
});

describe("the release harness", () => {
  it("reads production's pin from main's overlay before the move to operate/ and after it", () => {
    const overlay = "images:\n  - name: quay.io/tutors-sdk/tutors-reader\n    newTag: 18.0.0\n    digest: sha256:" + "a".repeat(64) + "\n";
    for (const path of ["deploy/k8s/overlays/reader/kustomization.yaml", "operate/deploy/k8s/overlays/reader/kustomization.yaml"]) {
      const repo = tree({ [path]: overlay });
      const git = (...args: string[]) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: repo });
      git("init", "-q");
      git("add", "-A");
      git("commit", "-qm", "overlay");
      expect(readOverlayPin(repo, "HEAD", "reader"), path).toEqual({ tag: "18.0.0", digest: `sha256:${"a".repeat(64)}` });
    }
  });
});
