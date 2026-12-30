// TypeScript 7.1 is the only TypeScript: `tsc` checks tools/scripts/, the libraries under src/ and tests/, and svelte-check checks the apps through
// @sveltejs/ts-content-mapper (#764). Nothing loads it as a library (#655). These checks keep a second
// TypeScript from coming back under an alias. The API site's TypeDoc needs TypeScript 6 and has it in a folder of its
// own, outside the workspace (docs/guides/API-SITE.md).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../tools/scripts/checks/lib/repo.ts";

const tracked = (patterns: string[]) =>
  execFileSync("git", ["ls-files", "--", ...patterns], { cwd: REPO_ROOT, encoding: "utf8" }).split("\n").filter(Boolean);

const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const TYPESCRIPT_7_1 = /^[\^~]?7\.(?:[1-9]|\d{2,})\./;
const ALIASES = ["@typescript/native", "@typescript/typescript6"];
const TYPESCRIPT_SPECIFIERS = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["'](typescript|@typescript\/typescript6|@typescript\/native)(?:\/[^"']*)?["']/;

const manifests = () =>
  tracked(["package.json", "src/**/package.json"])
    .filter((file) => !file.includes("/fixtures/"))
    .map((file) => ({ file, pkg: JSON.parse(readFileSync(join(REPO_ROOT, file), "utf8")) }));

describe("TypeScript versions", () => {
  it("installs TypeScript 7.1 or later wherever a package names typescript", () => {
    const ranges = manifests().flatMap(({ file, pkg }) =>
      FIELDS.map((field) => pkg[field]?.typescript)
        .filter((range): range is string => typeof range === "string")
        .map((range) => ({ file, range })),
    );
    expect(ranges.map(({ file }) => file)).toContain("package.json");
    expect(ranges.filter(({ range }) => !TYPESCRIPT_7_1.test(range)).map(({ file, range }) => `${file}: typescript ${range}`)).toEqual([]);
  });

  it("installs no second TypeScript under an alias", () => {
    const offenders = manifests().flatMap(({ file, pkg }) =>
      FIELDS.flatMap((field) => ALIASES.filter((alias) => pkg[field]?.[alias] !== undefined).map((alias) => `${file}: ${alias}`)),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the API site's TypeScript 6 out of the workspace, and in no other package", () => {
    const workspace = new Set(manifests().map(({ file }) => file));
    const others = tracked(["**/package.json"]).filter((file) => !file.includes("/fixtures/") && !workspace.has(file));
    const older = others.filter((file) => {
      const pkg = JSON.parse(readFileSync(join(REPO_ROOT, file), "utf8"));
      return FIELDS.some((field) => pkg[field]?.typescript !== undefined);
    });
    expect(older).toEqual(["tools/docs-site/package.json"]);
    expect(readFileSync(join(REPO_ROOT, "pnpm-workspace.yaml"), "utf8")).not.toContain("tools/docs-site");
  });

  it("gives every web app the Svelte content mapper, which svelte-check needs on TypeScript 7", () => {
    const root = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
    expect(root.devDependencies["@sveltejs/ts-content-mapper"]).toBeDefined();
    // The mapper is in tsconfig.check.json, which svelte-check reads; type-aware oxlint reads tsconfig.json and cannot run one.
    const apps = tracked(["src/apps/*/tsconfig.json"]);
    expect(apps.length).toBeGreaterThan(0);
    const mapper = /"contentMappers":\s*\[\s*\{\s*"package":\s*"@sveltejs\/ts-content-mapper"/;
    const text = (file: string) => readFileSync(join(REPO_ROOT, file), "utf8");
    expect(apps.filter((file) => !mapper.test(text(file.replace("tsconfig.json", "tsconfig.check.json"))))).toEqual([]);
    expect(apps.filter((file) => mapper.test(text(file)))).toEqual([]);
    expect(apps.filter((file) => !text(file.replace("tsconfig.json", "package.json")).includes("svelte-check --tsconfig ./tsconfig.check.json"))).toEqual([]);
  });

  it("lints with types: oxlint has typeAware on and its type checker installed", () => {
    const root = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
    expect(root.devDependencies["oxlint-tsgolint"]).toBeDefined();
    expect(JSON.parse(readFileSync(join(REPO_ROOT, ".oxlintrc.json"), "utf8")).options).toMatchObject({ typeAware: true });
  });

  it("type-checks tools/scripts/, the libraries under src/ and tests/ through the root tsconfig.json", () => {
    const solution = JSON.parse(readFileSync(join(REPO_ROOT, "tsconfig.json"), "utf8"));
    expect((solution.references as { path: string }[]).map((ref) => ref.path)).toEqual(["tools/scripts", "src", "tests"]);
  });

  it("has no code that loads TypeScript as a library", () => {
    const offenders = tracked(["*.ts", "*.mts", "*.cts", "*.js", "*.mjs", "*.cjs", "*.svelte"])
      .filter((file) => !file.includes("/fixtures/") && file !== "tests/architecture/typescript-versions.test.ts")
      .filter((file) => TYPESCRIPT_SPECIFIERS.test(readFileSync(join(REPO_ROOT, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
