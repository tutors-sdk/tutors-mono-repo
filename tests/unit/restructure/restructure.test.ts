// The program that moved the repository into the rung 10 layout (tools/scripts/restructure, docs/REPO-RESTRUCTURE.md).
// It has to run again on other contributors' branches, so it is tested on its own: the path map, each kind of
// reference it rewrites, the lockfile, the fixed edits, and a whole run on a small repository, twice.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EDITS, applyEdits } from "../../../tools/scripts/restructure/edits.mjs";
import { MOVES, SOURCE_MOVES, moves, toNew, toOld } from "../../../tools/scripts/restructure/path-map.mjs";
import { check, move, rewrite } from "../../../tools/scripts/restructure/restructure.mjs";
import { rewriteLockfile, rewriteText, treesFor } from "../../../tools/scripts/restructure/rewrite.mjs";

describe("the path map", () => {
  it("moves each package to its area", () => {
    expect(toNew("apps/reader/src/app.html")).toBe("src/apps/reader/src/app.html");
    expect(toNew("packages/jsr/tutors-cli/npm/tutors/package.json")).toBe("src/apps/cli/npm/tutors/package.json");
    expect(toNew("packages/jsr/gen/src/index.ts")).toBe("src/course/generator/src/index.ts");
    expect(toNew("packages/jsr/tutors/main.ts")).toBe("src/course/generator/tutors/main.ts");
    expect(toNew("packages/svelte/utils/rbac/src/index.ts")).toBe("src/platform/rbac/src/index.ts");
    expect(toNew("packages/jsr/realtime/src/index.ts")).toBe("src/services/community/realtime/src/index.ts");
  });

  it("moves the folders inside @tutors/ui-components, the longest match first", () => {
    expect(toNew("packages/svelte/ui-components/src/learning-objects/content/Card.svelte")).toBe("src/ui/components/src/content/Card.svelte");
    expect(toNew("packages/svelte/ui-components/src/quiz/QuizTaker.svelte")).toBe("src/ui/components/src/content/quiz/QuizTaker.svelte");
    expect(toNew("packages/svelte/ui-components/src/index.ts")).toBe("src/ui/components/src/index.ts");
  });

  it("moves the root folders and configs, and the architecture fixtures with the source", () => {
    expect(toNew("scripts/checks/knip.ts")).toBe("tools/scripts/checks/knip.ts");
    expect(toNew("knip.json")).toBe("tools/config/knip.json");
    expect(toNew("deploy/k8s/overlays/reader/kustomization.yaml")).toBe("operate/deploy/k8s/overlays/reader/kustomization.yaml");
    expect(toNew("etc/model.api.md")).toBe("reports/api/model.api.md");
    expect(toNew("ARCHITECTURE.md")).toBe("docs/ARCHITECTURE.md");
    expect(toNew("tests/architecture/fixtures/workspace/packages/svelte/course/src/a.ts")).toBe("tests/architecture/fixtures/workspace/src/services/course/src/a.ts");
  });

  it("leaves everything else where it is, and does not match a name that only starts like a moved one", () => {
    for (const path of ["package.json", "tests/unit/model/a.test.ts", "release/claims.yaml", "docs/slo.md", "proposal.md", "appsettings.json", "scripts2/x.ts"]) {
      expect(toNew(path)).toBe(path);
      expect(moves(path)).toBe(false);
    }
  });

  it("maps back: toOld undoes toNew for every move", () => {
    for (const [from] of MOVES) expect(toOld(toNew(`${from}/x.ts`))).toBe(`${from}/x.ts`);
  });

  it("sends no two folders to the same place", () => {
    const targets = MOVES.map(([, to]) => to);
    expect(new Set(targets).size).toBe(targets.length);
  });

  it("keeps every package name: the map moves folders, never renames a package", () => {
    // Every source move is a folder move; the package.json inside it travels unchanged (the move step keeps the blob).
    for (const [from, to] of SOURCE_MOVES) expect(toNew(`${from}/package.json`)).toBe(`${to}/package.json`);
  });
});

describe("rewriting references", () => {
  const files = [
    "src/apps/reader/src/routes/+page.svelte",
    "src/apps/reader/playwright.config.ts",
    "src/ui/components/src/content/quiz/QuizTaker.svelte",
    "src/ui/components/src/content/Card.svelte",
    "src/ui/components/src/index.ts",
    "src/services/course/src/index.ts",
    "tools/scripts/checks/knip.ts",
    "tools/scripts/checks/lib/repo.ts",
    "tools/config/knip.json",
    "operate/deploy/k8s/base/app.yaml",
    "docs/ARCHITECTURE.md",
    "docs/guides/SERVER-WRITES.md",
    ".github/workflows/ci.yml",
    "README.md",
    "package.json"
  ];
  const trees = treesFor(files);
  const rewritten = (file: string, text: string) => rewriteText(file, text, trees).text;

  it("follows a relative import out of a file that moved", () => {
    expect(rewritten("src/ui/components/src/index.ts", 'export { default as Card } from "./learning-objects/content/Card.svelte";')).toBe(
      'export { default as Card } from "./content/Card.svelte";'
    );
    expect(rewritten("src/ui/components/src/content/Card.svelte", 'import QuizTaker from "../../quiz/QuizTaker.svelte";')).toBe('import QuizTaker from "./quiz/QuizTaker.svelte";');
  });

  it("rewrites a path written from the root, in code, a workflow and a document", () => {
    expect(rewritten(".github/workflows/ci.yml", "run: pnpm tsx scripts/checks/knip.ts")).toBe("run: pnpm tsx tools/scripts/checks/knip.ts");
    expect(rewritten("package.json", '"check:knip": "tsx scripts/checks/knip.ts"')).toBe('"check:knip": "tsx tools/scripts/checks/knip.ts"');
    expect(rewritten("README.md", "See `packages/svelte/course` and deploy/k8s/base.")).toBe("See `src/services/course` and operate/deploy/k8s/base.");
  });

  it("rewrites a markdown link relative to the document, which may itself have moved", () => {
    expect(rewritten("README.md", "[architecture](ARCHITECTURE.md)")).toBe("[architecture](docs/ARCHITECTURE.md)");
    expect(rewritten("docs/ARCHITECTURE.md", "[writes](guides/SERVER-WRITES.md)")).toBe("[writes](guides/SERVER-WRITES.md)");
    expect(rewritten("docs/ARCHITECTURE.md", "[readme](README.md)")).toBe("[readme](../README.md)");
  });

  it("rewrites the package subpaths that moved inside @tutors/ui-components, and no others", () => {
    expect(rewritten("src/apps/reader/src/routes/+page.svelte", 'import Card from "@tutors/ui-components/learning-objects/content/Card.svelte";')).toBe(
      'import Card from "@tutors/ui-components/content/Card.svelte";'
    );
    expect(rewritten("src/apps/reader/src/routes/+page.svelte", 'import { Quiz } from "@tutors/quiz";')).toBe('import { Quiz } from "@tutors/quiz";');
  });

  it("deepens a parent path written next to __dirname when its file moved down a level", () => {
    expect(rewritten("src/apps/reader/playwright.config.ts", 'const root = resolve(__dirname, "../..");')).toBe('const root = resolve(__dirname, "../../..");');
  });

  it("rewrites a moved folder given as one segment of a path built from the root", () => {
    expect(rewritten("tools/scripts/checks/knip.ts", 'readdirSync(join(REPO_ROOT, "apps"))')).toBe('readdirSync(join(REPO_ROOT, "src/apps"))');
  });

  it("follows a root path after a variable that holds the root, not after one that names another folder", () => {
    expect(rewritten("tools/scripts/checks/mutation-pr.ts", "const c = `${REPO_ROOT}/stryker.config.json`;")).toBe("const c = `${REPO_ROOT}/tools/config/stryker.config.json`;");
    expect(rewritten("tools/scripts/checks/x.sh", 'CONFIG="$REPO_ROOT/stryker.config.json"')).toBe('CONFIG="$REPO_ROOT/tools/config/stryker.config.json"');
    for (const text of ["const configPath = `${PR_REPORT_DIR}/stryker.config.json`;", 'out="$OUT_DIR/knip.json"']) {
      expect(rewritten("tools/scripts/checks/mutation-pr.ts", text)).toBe(text);
    }
  });

  it("leaves alone what only looks like an old path", () => {
    for (const text of ['"scripts": { "build": "vite build" }', "the apps and packages of this repository", "https://example.com/apps/reader", "@tutors/course"]) {
      expect(rewritten("package.json", text)).toBe(text);
    }
  });

  it("rewrites a path that starts with / for the root, but not one inside a container", () => {
    expect(rewritten(".github/CODEOWNERS", "/apps/reader/ @tutors-sdk/maintainers")).toBe("/src/apps/reader/ @tutors-sdk/maintainers");
    expect(rewritten("tools/scripts/checks/knip.ts", "`/scripts/${options.script}`")).toBe("`/scripts/${options.script}`");
  });

  it("rewrites both the text and the target of a markdown link that are paths", () => {
    expect(rewritten("docs/ARCHITECTURE.md", "[./guides/SERVER-WRITES.md](./guides/SERVER-WRITES.md)")).toBe("[./guides/SERVER-WRITES.md](./guides/SERVER-WRITES.md)");
    expect(rewritten("README.md", "[./ARCHITECTURE.md](./ARCHITECTURE.md)")).toBe("[./docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)");
  });

  it("rewrites GitHub links to files on main", () => {
    expect(rewritten("README.md", "https://github.com/tutors-sdk/tutors-mono-repo/blob/main/packages/svelte/course/README.md")).toBe(
      "https://github.com/tutors-sdk/tutors-mono-repo/blob/main/src/services/course/README.md"
    );
  });

  it("is idempotent: rewriting its own output changes nothing", () => {
    const samples: [string, string][] = [
      [".github/workflows/ci.yml", "run: pnpm tsx scripts/checks/knip.ts && cat deploy/k8s/base/app.yaml"],
      ["README.md", "[architecture](ARCHITECTURE.md) and `packages/svelte/course`"],
      ["src/ui/components/src/index.ts", 'export * from "./learning-objects/content/Card.svelte";'],
      ["src/apps/reader/playwright.config.ts", 'resolve(__dirname, "../..")']
    ];
    for (const [file, text] of samples) {
      const once = rewritten(file, text);
      expect(once).not.toBe(text);
      expect(rewriteText(file, once, trees).changes).toEqual([]);
    }
  });
});

describe("the lockfile", () => {
  const lock = [
    "lockfileVersion: '9.0'",
    "",
    "importers:",
    "",
    "  .: {}",
    "",
    "  apps/reader:",
    "    dependencies:",
    "      '@tutors/course':",
    "        specifier: workspace:*",
    "        version: link:../../packages/svelte/course",
    "",
    "  packages/svelte/course:",
    "    dependencies:",
    "      '@tutors/rbac':",
    "        specifier: workspace:*",
    "        version: link:../utils/rbac",
    "",
    "packages:",
    ""
  ].join("\n");

  it("moves the importers and their links, sorted as pnpm writes them", () => {
    const out = rewriteLockfile(lock);
    expect(out).toContain("  src/apps/reader:\n    dependencies:\n      '@tutors/course':\n        specifier: workspace:*\n        version: link:../../services/course");
    expect(out).toContain("  src/services/course:\n    dependencies:\n      '@tutors/rbac':\n        specifier: workspace:*\n        version: link:../../platform/rbac");
    expect(out.indexOf("src/apps/reader:")).toBeLessThan(out.indexOf("src/services/course:"));
    expect(rewriteLockfile(out)).toBe(out);
  });
});

describe("the fixed edits", () => {
  it("each applies once, and a second run leaves the file as it is", () => {
    for (const edit of EDITS) {
      const text = `before\n${edit.from}\nafter\n`;
      const once = applyEdits(edit.file, text);
      expect(once).toContain(edit.to);
      expect(applyEdits(edit.file, once)).toBe(once);
    }
  });

  it("says so when the text an edit replaces is not there", () => {
    const logged: string[] = [];
    const edit = EDITS.find((e) => e.to !== "")!;
    applyEdits(edit.file, "nothing to see\n", (...lines: string[]) => {
      logged.push(...lines);
    });
    expect(logged.join("\n")).toContain(edit.file);
  });

  it("keeps the file's line endings", () => {
    const edit = EDITS.find((e) => e.from.includes("\n"))!;
    const crlf = `a\r\n${edit.from.replaceAll("\n", "\r\n")}\r\nb\r\n`;
    expect(applyEdits(edit.file, crlf)).toBe(`a\r\n${edit.to.replaceAll("\n", "\r\n")}\r\nb\r\n`);
  });
});

describe("a whole run on a small repository", () => {
  let repo: string;
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };

  function makeRepo() {
    repo = mkdtempSync(join(tmpdir(), "restructure-"));
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "test");
    git("config", "core.autocrlf", "false");
    write("package.json", '{\n  "scripts": { "check:knip": "tsx scripts/checks/knip.ts --config knip.json" }\n}\n');
    write("knip.json", '{ "workspaces": {} }\n');
    write("scripts/checks/knip.ts", 'import { readFileSync } from "node:fs";\nexport const config = readFileSync("knip.json", "utf8");\n');
    write("apps/reader/src/app.ts", 'import { course } from "@tutors/course";\nexport const app = course;\n');
    write("packages/svelte/course/src/index.ts", "export const course = 1;\n");
    write("packages/svelte/ui-components/src/index.ts", 'export * from "./learning-objects/content/card.ts";\nexport * from "./quiz/quiz.ts";\n');
    write("packages/svelte/ui-components/src/learning-objects/content/card.ts", "export const card = 1;\n");
    write("packages/svelte/ui-components/src/quiz/quiz.ts", "export const quiz = 1;\n");
    write("CHANGELOG.md", "- moved scripts/checks/knip.ts\n");
    git("add", "-A");
    git("commit", "-qm", "old layout");
  }

  it("renames without changing content, then rewrites, and a second run changes nothing", () => {
    makeRepo();
    const quiet = { log: () => true };
    move(repo, quiet);
    git("commit", "-qm", "move");
    // Every file the move touched is a pure rename: git sees 100% similarity.
    const renames = git("show", "--name-status", "-M", "--format=", "HEAD").trim().split("\n");
    expect(renames.length).toBe(7);
    for (const line of renames) expect(line).toMatch(/^R100\t/);

    rewrite(repo, quiet);
    git("commit", "-qm", "rewrite");
    expect(readFileSync(join(repo, "package.json"), "utf8")).toContain("tsx tools/scripts/checks/knip.ts --config tools/config/knip.json");
    expect(readFileSync(join(repo, "tools/scripts/checks/knip.ts"), "utf8")).toContain('readFileSync("tools/config/knip.json", "utf8")');
    expect(readFileSync(join(repo, "src/ui/components/src/index.ts"), "utf8")).toBe('export * from "./content/card.ts";\nexport * from "./content/quiz/quiz.ts";\n');
    // History is not rewritten.
    expect(readFileSync(join(repo, "CHANGELOG.md"), "utf8")).toBe("- moved scripts/checks/knip.ts\n");

    expect(move(repo, quiet)).toEqual([]);
    expect(rewrite(repo, quiet)).toEqual([]);
    expect(git("status", "--porcelain")).toBe("");
  });

  it("will not rewrite a tree that has not been moved", () => {
    makeRepo();
    expect(() => rewrite(repo, { log: () => true })).toThrow(/run the move step first/);
  });

  it("refuses to move a file onto one that is already there", () => {
    makeRepo();
    write("src/services/course/src/index.ts", "export const clash = 1;\n");
    git("add", "-A");
    git("commit", "-qm", "clash");
    expect(() => move(repo, { log: () => true })).toThrow(/in the way of the move/);
  });

  it("lists the old paths left for a reviewer, and changes nothing", () => {
    makeRepo();
    const found = check(repo, { log: () => true });
    expect(found.some((line: string) => line.startsWith("package.json:2:"))).toBe(true);
    expect(git("status", "--porcelain")).toBe("");
  });
});
