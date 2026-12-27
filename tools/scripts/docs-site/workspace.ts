/**
 * What the API site documents, read from the workspace: the packages under src/, what each one is for, which uses
 * which, and the TypeScript files their package.json exports. Nothing here is a list to keep up to date.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { byCodeUnit } from "../lib/order.mjs";
import { toPosix, walk } from "../checks/lib/repo.ts";

export const AREAS = ["course", "platform", "services", "ui", "apps"] as const;
export type Area = (typeof AREAS)[number];

/** A TypeScript file another package can import. */
export interface EntryPoint {
  /** What an import names, `@tutors/course-rules/quiz`. */
  specifier: string;
  /** Its folder under /api on the site, `course-rules/quiz`. */
  module: string;
  /** Repository-relative path. */
  file: string;
}

export interface WorkspacePackage {
  name: string;
  /** Its folder under /api, `course-rules`, or for an app `apps/reader`. */
  slug: string;
  area: Area;
  path: string;
  description: string;
  dependsOn: string[];
  usedBy: string[];
  entryPoints: EntryPoint[];
  components: ComponentFile[];
}

/** A Svelte component another package can import. */
export interface ComponentFile {
  /** What an import names, `@tutors/ui-components/layout/Card.svelte`. */
  specifier: string;
  /** Repository-relative path. */
  file: string;
}

interface Manifest {
  name: string;
  description?: string;
  exports?: Record<string, ExportTarget>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}
type ExportTarget = string | Record<string, string>;

const ARCHITECTURE = "docs/ARCHITECTURE.md";
/** Translations are data: one table of strings per language. */
const NOT_API = /^@tutors\/i18n\/messages\//;

/** The packages table's description of each package (tests/architecture/architecture-doc.test.ts keeps every package in it). */
function descriptions(root: string): Map<string, string> {
  const file = join(root, ARCHITECTURE);
  const rows = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
  const found = new Map<string, string>();
  for (const row of rows) {
    const [, name, path, description] = row.split("|").map((cell) => cell.trim());
    if (/^`[^`]+`$/.test(name ?? "") && /^`src\/[^`]+`$/.test(path ?? "") && description) found.set(name.slice(1, -1), description);
  }
  return found;
}

const isComponent = (file: string) => file.endsWith(".svelte") && !/(?:^|\/)_/.test(file);
const isScript = (file: string) => /\.(?:ts|js)$/.test(file) && !file.endsWith(".d.ts") && !/\.(?:test|spec)\.ts$/.test(file);

/** The files one `exports` line reaches; a `*` stands for any path, as Node reads it. */
function exportedFiles(root: string, dir: string, key: string, target: ExportTarget, accept: (file: string) => boolean): { key: string; file: string }[] {
  const path = typeof target === "string" ? target : (target.types ?? target.default ?? target.svelte);
  if (!path) return [];
  const file = `${dir}/${path.replace(/^\.\//, "")}`;
  if (!file.includes("*")) return accept(file) ? [{ key, file }] : [];
  const [before, after] = file.split("*");
  return walk(join(root, before), accept)
    .map((found) => toPosix(found, root))
    .filter((found) => found.endsWith(after))
    .map((found) => ({ key: key.replaceAll("*", () => found.slice(before.length, found.length - after.length)), file: found }));
}

function entryPointsOf(root: string, dir: string, slug: string, manifest: Manifest): EntryPoint[] {
  const seen = new Set<string>();
  return Object.entries(manifest.exports ?? {})
    .flatMap(([key, target]) => exportedFiles(root, dir, key, target, isScript))
    .map(({ key, file }) => {
      const below = key.replace(/^\.\/?/, "");
      return { specifier: below ? `${manifest.name}/${below}` : manifest.name, module: below ? `${slug}/${below.replace(/(?:\.svelte)?\.(?:ts|js)$/, "")}` : slug, file };
    })
    .filter(({ specifier, file }) => {
      if (NOT_API.test(specifier) || seen.has(file)) return false;
      seen.add(file);
      return true;
    });
}

function componentsOf(root: string, dir: string, manifest: Manifest): ComponentFile[] {
  return Object.entries(manifest.exports ?? {})
    .flatMap(([key, target]) => exportedFiles(root, dir, key, target, isComponent))
    .map(({ key, file }) => ({ specifier: `${manifest.name}/${key.replace(/^\.\//, "")}`, file }))
    .sort((a, b) => byCodeUnit(a.specifier, b.specifier));
}

/** An app is named by its folder: `tutors`, the npm package, and `@tutors/tutors`, the generator, would share a name. */
export const slugOf = (name: string, area: Area, path: string): string => (area === "apps" ? path.replace(/^src\//, "") : name.replace(/^@tutors\//, ""));

export function readWorkspace(root: string): WorkspacePackage[] {
  const described = descriptions(root);
  const manifests = AREAS.flatMap((area) =>
    walk(join(root, "src", area), (name) => name === "package.json").map((file) => {
      const path = toPosix(file, root).replace(/\/package\.json$/, "");
      return { area, path, manifest: JSON.parse(readFileSync(file, "utf8")) as Manifest };
    })
  );
  const names = new Set(manifests.map(({ manifest }) => manifest.name));
  const dependenciesOf = ({ dependencies, peerDependencies, devDependencies }: Manifest) =>
    [...new Set(Object.keys({ ...dependencies, ...peerDependencies, ...devDependencies }))].filter((name) => names.has(name)).sort(byCodeUnit);

  return manifests
    .map(({ area, path, manifest }) => ({ area, path, manifest, slug: slugOf(manifest.name, area, path) }))
    .map(({ area, path, manifest, slug }) => ({
      name: manifest.name,
      slug,
      area,
      path,
      description: described.get(manifest.name) ?? manifest.description ?? "",
      dependsOn: dependenciesOf(manifest),
      usedBy: manifests
        .filter((other) => dependenciesOf(other.manifest).includes(manifest.name))
        .map((other) => other.manifest.name)
        .sort(byCodeUnit),
      entryPoints: area === "apps" ? [] : entryPointsOf(root, path, slug, manifest),
      components: area === "apps" ? [] : componentsOf(root, path, manifest)
    }))
    .sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area) || byCodeUnit(a.name, b.name));
}
