// Tools that read the repository at a git ref (the release harness, the generator differential, the changelog, the
// quality record) meet both layouts: 18.0.0 and earlier have apps/ and packages/, later commits have src/.
// tools/scripts/lib/layout.mjs tells them apart; these tests hold it to both.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  NODE_PACKAGES,
  SVELTE_PACKAGES,
  SVELTE_ROOTS,
  changedPaths,
  currentPath,
  generatorFolders,
  inSveltePackage,
  isWebApp,
  layoutAt,
  layoutOfTree,
  pathIn
} from "../../../tools/scripts/lib/layout.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree(files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "layout-"));
  dirs.push(dir);
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), "x\n");
  }
  return dir;
}

describe("telling the layouts apart", () => {
  it("reads a tree on disk", () => {
    expect(layoutOfTree(tree(["packages/jsr/gen/package.json", "apps/reader/package.json"]))).toBe("packages");
    expect(layoutOfTree(tree(["src/course/generator/package.json", "src/apps/reader/package.json"]))).toBe("src");
  });

  it("reads a git ref, before and after the move", () => {
    const repo = tree(["packages/jsr/gen/package.json"]);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
    git("init", "-q");
    git("-c", "user.email=t@example.com", "-c", "user.name=t", "add", "-A");
    git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "old");
    git("tag", "old");
    mkdirSync(join(repo, "src/course"), { recursive: true });
    git("mv", "packages/jsr/gen", "src/course/generator");
    git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "new");
    expect(layoutAt("old", repo)).toBe("packages");
    expect(layoutAt("HEAD", repo)).toBe("src");
  });
});

describe("finding a path in either layout", () => {
  it("names the generator's entry and its libraries in the layout of the tree being read", () => {
    expect(pathIn("src", "src/course/generator/tutors/main.ts")).toBe("src/course/generator/tutors/main.ts");
    expect(pathIn("packages", "src/course/generator/tutors/main.ts")).toBe("packages/jsr/tutors/main.ts");
    expect(pathIn("packages", "operate/deploy/k8s/overlays/reader/kustomization.yaml")).toBe("deploy/k8s/overlays/reader/kustomization.yaml");
    expect(generatorFolders("packages")).toEqual(["packages/jsr"]);
    expect(generatorFolders("src")).toEqual(["src/course"]);
  });

  it("reads an old path where it is now", () => {
    expect(currentPath("apps/reader/src/app.html")).toBe("src/apps/reader/src/app.html");
    expect(currentPath("src/apps/reader/src/app.html")).toBe("src/apps/reader/src/app.html");
  });
});

describe("the files a diff across the move changed", () => {
  it("leaves out a file the move only renamed, and reads the rest in the current layout", () => {
    const diff = [
      "R100\tpackages/svelte/course/src/a.ts\tsrc/services/course/src/a.ts",
      "R087\tpackages/svelte/course/src/b.ts\tsrc/services/course/src/b.ts",
      "M\tpackages/jsr/model/src/c.ts",
      "A\tsrc/ui/themes/src/d.ts",
      "D\tapps/reader/src/e.ts",
      "R100\tsrc/ui/themes/src/old.ts\tsrc/ui/themes/src/new.ts"
    ].join("\n");
    expect(changedPaths(diff)).toEqual([
      "src/services/course/src/b.ts",
      "src/course/model/src/c.ts",
      "src/ui/themes/src/d.ts",
      "src/apps/reader/src/e.ts",
      "src/ui/themes/src/new.ts"
    ]);
  });

  it("reads Windows line endings and an empty diff", () => {
    expect(changedPaths("M\ta.ts\r\nM\tb.ts\r\n")).toEqual(["a.ts", "b.ts"]);
    expect(changedPaths("")).toEqual([]);
  });
});

describe("the kinds of package", () => {
  it("lists the Node packages that were packages/jsr", () => {
    expect(NODE_PACKAGES).toContain("src/course/generator");
    expect(NODE_PACKAGES).toContain("src/apps/cli");
    expect(NODE_PACKAGES).not.toContain("src/services/course");
  });

  it("lists the Svelte packages that were packages/svelte, and walks none twice", () => {
    expect(SVELTE_PACKAGES).toContain("src/services/community/realtime-supabase");
    expect(SVELTE_ROOTS).toContain("src/services/community");
    expect(SVELTE_ROOTS).not.toContain("src/services/community/realtime-supabase");
  });

  it("tells a Svelte package's file from one of a Node package nested inside it", () => {
    expect(inSveltePackage("src/services/community/src/a.ts")).toBe(true);
    expect(inSveltePackage("src/services/community/realtime-supabase/src/a.ts")).toBe(true);
    expect(inSveltePackage("src/services/community/realtime/src/a.ts")).toBe(false);
    expect(inSveltePackage("src/course/model/src/a.ts")).toBe(false);
    expect(inSveltePackage("src/apps/reader/src/a.ts")).toBe(false);
  });

  it("counts the SvelteKit apps, not the tutors program or a README, as apps", () => {
    expect(["reader", "catalogue", "live", "time", "validator", "cli", "README.md"].filter(isWebApp)).toEqual(["reader", "catalogue", "live", "time", "validator"]);
  });
});
