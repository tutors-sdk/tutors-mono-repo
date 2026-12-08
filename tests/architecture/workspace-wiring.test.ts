import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, toPosix } from "../../scripts/checks/lib/repo.ts";
import { parseModule, plainStringValue, walk, type Node } from "../../scripts/checks/lib/syntax.ts";
import { workspaceAliases } from "../../vitest.aliases.ts";

/**
 * A package that moves keeps three sets of wiring in step: the test runner's aliases, each package's
 * exports, and the dependencies a package declares, which are what pnpm links and what the bundle of
 * the `tutors` npm package and the release programs resolve. The unit tests only exercise the first,
 * so a move can pass every test here and still fail when the program is built. These tests read the
 * other two.
 */
type Manifest = { name?: string; exports?: string | Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

const readJson = (path: string): Manifest => JSON.parse(readFileSync(path, "utf8")) as Manifest;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return ["node_modules", "test", "dist", "coverage", ".svelte-kit"].includes(entry.name) ? [] : sourceFiles(join(dir, entry.name));
    return /\.ts$/.test(entry.name) && !/\.(d|test)\.ts$/.test(entry.name) ? [join(dir, entry.name)] : [];
  });
}

/** Every module specifier a file names: imports, re-exports and dynamic `import()`. */
export function specifiersOf(file: string, text = readFileSync(file, "utf8")): string[] {
  const found: string[] = [];
  walk(parseModule(file, text), (node) => {
    if ((node.type === "ImportDeclaration" || node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") && node.source) {
      const specifier = plainStringValue(node.source as Node);
      if (specifier !== undefined) found.push(specifier);
    } else if (node.type === "ImportExpression") {
      const specifier = plainStringValue(node.source as Node);
      if (specifier !== undefined) found.push(specifier);
    }
  });
  return found;
}

const exportsOf = (manifest: Manifest): Record<string, string> => (typeof manifest.exports === "string" ? { ".": manifest.exports } : (manifest.exports ?? {}));

/** `@tutors/domain/course` is package `@tutors/domain`, subpath `./course`. */
function split(specifier: string): { name: string; subpath: string } {
  const [scope, name, ...rest] = specifier.split("/");
  return { name: `${scope}/${name}`, subpath: rest.length > 0 ? `./${rest.join("/")}` : "." };
}

/**
 * The `@tutors/*` imports of one package that its bundle could not resolve: the package named is not
 * one the importer declares as a dependency, is not in the workspace, or has no such export.
 */
export function unresolvedInWorkspace(specifiers: string[], own: Manifest, members: Map<string, Manifest>): string[] {
  const declared = new Set([own.name, ...Object.keys({ ...own.dependencies, ...own.devDependencies })]);
  return [...new Set(specifiers.filter((specifier) => specifier.startsWith("@tutors/")))].flatMap((specifier) => {
    const { name, subpath } = split(specifier);
    const member = members.get(name);
    if (!member) return [`${specifier}: ${name} is not a workspace package`];
    if (!declared.has(name)) return [`${specifier}: ${name} is not in the package's dependencies`];
    return subpath in exportsOf(member) ? [] : [`${specifier}: ${name} has no export "${subpath}"`];
  });
}

/** The folders of the course tools and of every workspace package they reach: what the `tutors` program is built from. */
const TOOL_FOLDERS = ["packages/jsr", "packages/adapters/driven", "packages/platform"];
const RING_FOLDERS = ["packages/domain", "packages/application"];

describe("workspace wiring", () => {
  const candidates = [...RING_FOLDERS, ...TOOL_FOLDERS.flatMap((parent) => readdirSync(join(REPO_ROOT, parent)).map((dir) => `${parent}/${dir}`))];
  const packagePaths = candidates.filter((path) => existsSync(join(REPO_ROOT, path, "package.json")));
  const packageDirs = packagePaths.map((path) => join(REPO_ROOT, path));
  const members = new Map(packageDirs.map((dir) => [readJson(join(dir, "package.json")).name ?? dir, readJson(join(dir, "package.json"))]));
  const dirOf = new Map(packagePaths.map((path) => [readJson(join(REPO_ROOT, path, "package.json")).name, path]));

  /** The folders of the packages reached from these, through their `@tutors/*` imports. */
  const reachedFrom = (starts: string[]): string[] => {
    const reached = new Set<string>();
    const visit = (dir: string) => {
      if (reached.has(dir)) return;
      reached.add(dir);
      for (const specifier of sourceFiles(join(REPO_ROOT, dir)).flatMap((file) => specifiersOf(file))) {
        const next = specifier.startsWith("@tutors/") ? dirOf.get(split(specifier).name) : undefined;
        if (next) visit(next);
      }
    };
    for (const start of starts) visit(start);
    return [...reached];
  };

  it("every alias of the test runner points at a file that exists", () => {
    const missing = Object.entries(workspaceAliases).filter(([, target]) => !existsSync(target)).map(([name, target]) => `${name} -> ${toPosix(target)}`);
    expect(Object.keys(workspaceAliases).length).toBeGreaterThan(40);
    expect(missing).toEqual([]);
  });

  it("every package the course tools can reach is named and exports files that exist", () => {
    expect(packageDirs.length).toBeGreaterThan(20);
    const broken = packageDirs.flatMap((dir) => {
      const manifest = readJson(join(dir, "package.json"));
      const lost = Object.entries(exportsOf(manifest)).filter(([, file]) => typeof file === "string" && !file.includes("dist/") && !existsSync(join(dir, file))).map(([key, file]) => `${toPosix(dir)}: export "${key}" -> ${file} does not exist`);
      return manifest.name?.startsWith("@tutors/") ? lost : [`${toPosix(dir)}: not named @tutors/<name>`, ...lost];
    });
    expect(broken).toEqual([]);
  });

  it("every @tutors import the tutors program is built from resolves to a declared dependency's export", () => {
    // packages/npm/tutors/build.mjs compiles in every @tutors package the command line reaches, resolved as Node does.
    const built = reachedFrom(["packages/jsr/tutors-cli"]);
    expect(built.length).toBeGreaterThan(8);
    const unresolved = built.flatMap((dir) => {
      const own = readJson(join(REPO_ROOT, dir, "package.json"));
      const specifiers = sourceFiles(join(REPO_ROOT, dir)).flatMap((file) => specifiersOf(file));
      return unresolvedInWorkspace(specifiers, own, members).map((finding) => `${dir}: ${finding}`);
    });
    expect(unresolved).toEqual([]);
  });

  it("the test runner and the packages agree on which file an export is", () => {
    const disagreeing = [...members.entries()].flatMap(([name, manifest]) => {
      const dir = join(REPO_ROOT, dirOf.get(name)!);
      return Object.entries(exportsOf(manifest)).flatMap(([subpath, file]) => {
        const alias = workspaceAliases[subpath === "." ? name : `${name}/${subpath.slice(2)}`];
        return alias === undefined || typeof file !== "string" || alias === join(dir, file) ? [] : [`${name} ${subpath}: alias ${toPosix(alias)}, package.json ${toPosix(join(dir, file))}`];
      });
    });
    expect(disagreeing).toEqual([]);
  });

  it("the generator comparison carries every workspace package the generators import", () => {
    // scripts/checks/generator-diff.ts runs the generators from a tree that holds only these paths.
    const script = readFileSync(join(REPO_ROOT, "scripts/checks/generator-diff.ts"), "utf8");
    const carried: string[] = JSON.parse(/const GENERATOR_PATHS = (\[[^\]]*\]);/.exec(script)![1]);
    const reached = reachedFrom(["packages/jsr/tutors", "packages/jsr/tutors-lite"]);
    expect(reached.length).toBeGreaterThan(4);
    const left = reached.filter((dir) => !carried.some((path) => dir === path || dir.startsWith(`${path}/`)));
    expect(left).toEqual([]);
  });

  it("the release baseline builder looks for libraries in every folder the tutors program is built from", () => {
    // scripts/release/tutors-at.mjs bundles the program of an older tree; it finds @tutors libraries only in these folders.
    const script = readFileSync(join(REPO_ROOT, "scripts/release/tutors-at.mjs"), "utf8");
    const folders: string[] = JSON.parse(/const LIBRARY_FOLDERS = (\[[^\]]*\]);/.exec(script)![1]);
    const left = reachedFrom(["packages/jsr/tutors-cli"]).filter((dir) => !folders.some((pattern) => (pattern.endsWith("/*") ? dir.startsWith(pattern.slice(0, -1)) : dir === pattern)));
    expect(left).toEqual([]);
  });

  describe("negative fixtures", () => {
    const domain: Manifest = { name: "@tutors/domain", exports: { ".": "./src/index.ts", "./course": "./src/course/index.ts" } };
    const known = new Map([["@tutors/domain", domain]]);

    it("accepts a declared dependency's export, the package's own name and anything outside @tutors", () => {
      const own: Manifest = { name: "@tutors/tutors-model-lib", dependencies: { "@tutors/domain": "workspace:*" } };
      expect(unresolvedInWorkspace(["@tutors/domain", "@tutors/domain/course", "node:fs", "./local.ts", "js-yaml"], own, known)).toEqual([]);
    });

    it("names a package that is not in the workspace", () => {
      expect(unresolvedInWorkspace(["@tutors/logger"], {}, known)).toEqual(["@tutors/logger: @tutors/logger is not a workspace package"]);
    });

    it("names a workspace package the importer does not declare", () => {
      expect(unresolvedInWorkspace(["@tutors/domain/course"], { name: "@tutors/tutors-gen-lib" }, known)).toEqual(["@tutors/domain/course: @tutors/domain is not in the package's dependencies"]);
    });

    it("names a subpath the package does not export, once however often it is imported", () => {
      const own: Manifest = { dependencies: { "@tutors/domain": "workspace:*" } };
      expect(unresolvedInWorkspace(["@tutors/domain/secret", "@tutors/domain/secret"], own, known)).toEqual(['@tutors/domain/secret: @tutors/domain has no export "./secret"']);
    });

    it("reads static, re-exported and dynamic imports", () => {
      const text = 'import a from "@tutors/a";\nexport { b } from "@tutors/b";\nexport * from "./c.ts";\nconst d = await import("@tutors/d");\nconst e = load("@tutors/not-an-import");';
      expect(specifiersOf("x.ts", text)).toEqual(["@tutors/a", "@tutors/b", "./c.ts", "@tutors/d"]);
    });
  });
});

