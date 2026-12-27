// docs/ARCHITECTURE.md names every workspace package, many paths and every dependency-cruiser rule. These tests keep
// it honest: a name that stops existing fails, and so does a package or rule that exists but is not in the document.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { workspacePackageNames } from "../../tools/scripts/checks/completeness.ts";
import { REPO_ROOT, readText } from "../../tools/scripts/checks/lib/repo.ts";

const DOC = "docs/ARCHITECTURE.md";
const doc = readText(join(REPO_ROOT, DOC)).replace(/\r\n/g, "\n");

/** The document without fenced code blocks, which hold examples rather than claims. */
const prose = doc.replace(/^(```|~~~)[\s\S]*?^\1/gm, "");

/** The text of one `## ` section, up to the next one. */
function section(heading: string): string {
  const start = prose.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`${DOC} has no "## ${heading}" section`);
  const end = prose.indexOf("\n## ", start + 1);
  return prose.slice(start, end < 0 ? undefined : end);
}

/** The backticked cells of each table row: [first cell, second cell]. */
function rows(text: string): string[][] {
  return text
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim())
    );
}

const code = (cell: string | undefined) => /^`([^`]+)`$/.exec(cell ?? "")?.[1];

/** Repository paths in backticks, without placeholders or globs. */
const ROOTS = /^(?:src|tools|operate|tests|reports|release|docs)\//;
const namedPaths = [...new Set([...prose.matchAll(/`([^`\s]+)`/g)].map((m) => m[1]))].filter((path) => ROOTS.test(path) && !/[<>*{}]/.test(path));

describe(`${DOC} (runway tier A)`, () => {
  it("names only paths that exist", () => {
    expect(namedPaths.length).toBeGreaterThan(50);
    expect(namedPaths.filter((path) => !existsSync(join(REPO_ROOT, path.replace(/\/$/, ""))))).toEqual([]);
  });

  it("lists every workspace package under src/ once, with the folder that holds it", () => {
    const listed = rows(section("Every package"))
      .map(([name, path]) => [code(name), code(path)])
      .filter((row): row is [string, string] => row.every(Boolean));
    const wrong = listed.filter(([name, path]) => {
      const manifest = join(REPO_ROOT, path, "package.json");
      return !existsSync(manifest) || JSON.parse(readText(manifest)).name !== name;
    });
    expect(wrong).toEqual([]);
    const names = listed.map(([name]) => name).sort();
    expect(names).toEqual([...new Set(names)]);
    expect(names).toEqual([...workspacePackageNames()].sort());
  });

  it("explains every dependency-cruiser rule, and only rules that exist", () => {
    const config = createRequire(import.meta.url)(join(REPO_ROOT, "tools/config/.dependency-cruiser.cjs"));
    const rules = (config.forbidden as { name: string }[]).map((rule) => rule.name).sort();
    const explained = rows(section("Where the boundaries are enforced"))
      .map(([name]) => code(name))
      .filter((name): name is string => name !== undefined && /^[a-z][a-z-]*$/.test(name))
      .sort();
    expect(explained).toEqual(rules);
  });
});
