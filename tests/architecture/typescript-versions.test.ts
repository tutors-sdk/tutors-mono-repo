// TypeScript 7 is the compiler (`tsc`, installed as @typescript/native). TypeScript 6 stays installed under
// the `typescript` name only because svelte-check loads its JS API, which TypeScript 7 does not have (#655).
// These checks keep it that way until Svelte supports TypeScript 7.1 and TypeScript 6 can go.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../tools/scripts/checks/lib/repo.ts";

const tracked = (patterns: string[]) =>
  execFileSync("git", ["ls-files", "--", ...patterns], { cwd: REPO_ROOT, encoding: "utf8" }).split("\n").filter(Boolean);

const TS6_ALIAS = /^npm:@typescript\/typescript6@/;
const TS6_SPECIFIERS = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["'](typescript|@typescript\/typescript6|@typescript\/native)(?:\/[^"']*)?["']/;

describe("TypeScript versions", () => {
  it("installs TypeScript 7 as the compiler at the root", () => {
    const root = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
    expect(root.devDependencies["@typescript/native"]).toMatch(/^npm:typescript@\^7\./);
  });

  it("names TypeScript 6 only through @typescript/typescript6, so `tsc` stays TypeScript 7", () => {
    const offenders = tracked(["package.json", "src/apps/*/package.json", "packages/**/package.json"])
      .filter((file) => !file.includes("/fixtures/"))
      .flatMap((file) => {
        const pkg = JSON.parse(readFileSync(join(REPO_ROOT, file), "utf8"));
        return ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]
          .map((field) => pkg[field]?.typescript)
          .filter((range): range is string => typeof range === "string" && !TS6_ALIAS.test(range))
          .map((range) => `${file}: typescript ${range}`);
      });
    expect(offenders).toEqual([]);
  });

  it("type-checks every app and tools/scripts/ with TypeScript 7 through the root tsconfig.json", () => {
    const solution = JSON.parse(readFileSync(join(REPO_ROOT, "tsconfig.json"), "utf8"));
    const referenced = (solution.references as { path: string }[]).map((ref) => ref.path).sort();
    const apps = [...new Set(tracked(["src/apps/*/tsconfig.json"]).map((file) => file.replace(/\/tsconfig\.json$/, "")))];
    expect(referenced).toEqual([...apps, "scripts"].sort());
  });

  it("has no code that loads TypeScript as a library", () => {
    const offenders = tracked(["*.ts", "*.mts", "*.cts", "*.js", "*.mjs", "*.cjs", "*.svelte"])
      .filter((file) => !file.includes("/fixtures/") && file !== "tests/architecture/typescript-versions.test.ts")
      .filter((file) => TS6_SPECIFIERS.test(readFileSync(join(REPO_ROOT, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
