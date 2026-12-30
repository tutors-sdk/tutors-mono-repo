/**
 * The Tutors API site: a page for every package, exported name, Svelte component and route, generated from the code,
 * and the same map for AI agents (llms.txt, map.json and every page's markdown).
 *
 *   pnpm --dir tools/docs-site install --frozen-lockfile     # once: TypeDoc and VitePress, outside the workspace
 *   pnpm docs:site                                           # tools/docs-site/dist
 *   pnpm docs:site --serve                                   # the site at http://localhost:5179, no build
 *
 * Nothing it writes is committed. .github/workflows/docs-site.yml builds it on a pull request, where a broken link
 * fails, and publishes it from main. DOCS_BASE is the path it is served under (default /tutors-mono-repo/).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO_ROOT, walk } from "./checks/lib/repo.ts";
import { readComponent } from "./docs-site/components.ts";
import { buildMap, buildSidebar, commentCoverage, renderLlms, renderLlmsFull, renderPages, withImport, type ApiModule, type Site } from "./docs-site/pages.ts";
import { readRoutes } from "./docs-site/routes.ts";
import { readWorkspace, type WorkspacePackage } from "./docs-site/workspace.ts";
import { buildDashboard, renderDashboard } from "./ears-dashboard.ts";

export const SITE_DIR = "tools/docs-site";
export const REPOSITORY = "https://github.com/tutors-sdk/tutors-mono-repo";
export const SITE_ORIGIN = "https://tutors-sdk.github.io";
const INSTALL = `pnpm --dir ${SITE_DIR} install --frozen-lockfile`;

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** Everything the site says that does not need TypeDoc. */
export function readSite(root: string, packages: WorkspacePackage[], modules: ApiModule[], { commit, url }: { commit: string; url: string }): Site {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
  return {
    version,
    commit,
    repository: REPOSITORY,
    url,
    packages,
    modules,
    components: packages.flatMap((pkg) => pkg.components.map((component) => ({ ...component, ...readComponent(readFileSync(join(root, component.file), "utf8")) }))),
    routes: readRoutes(root)
  };
}

/**
 * Writes the site's markdown and data beside the pages TypeDoc left in `content/api`, and fails when an exported name
 * has no page there.
 */
export function writeSite(site: Site, dir: string): void {
  const content = join(dir, "content");
  const entries = new Map(site.packages.flatMap((pkg) => pkg.entryPoints.map((entry) => [entry.module, { entry, pkg }] as const)));
  const missing: string[] = [];
  const done = new Set<string>();
  // A package's own entry point is listed before the ones below it, so a name both export is imported from the package.
  for (const module of site.modules) {
    const owner = entries.get(module.module);
    if (!owner) continue;
    for (const name of module.exports) {
      const page = `api/${name.page}`;
      const file = join(content, page);
      if (!name.page || !existsSync(file)) missing.push(`${module.specifier}: ${name.name}`);
      else if (!done.has(page)) writeFileSync(file, withImport(readFileSync(file, "utf8"), page, owner.entry, name, owner.pkg));
      done.add(page);
    }
  }
  if (missing.length > 0) throw new Error(`No page was written for:\n${missing.join("\n")}`);

  const pages = renderPages(site);
  for (const [page, markdown] of pages) write(join(content, page), markdown);
  write(join(content, "public/llms.txt"), renderLlms(site));
  write(join(content, "public/llms-full.txt"), renderLlmsFull(site, pages));
  write(join(content, "public/map.json"), `${JSON.stringify(buildMap(site), null, 1)}\n`);
  write(join(dir, ".vitepress/generated/sidebar.json"), JSON.stringify(buildSidebar(site)));
}

function main(args: string[]): void {
  const dir = join(REPO_ROOT, SITE_DIR);
  if (!existsSync(join(dir, "node_modules"))) {
    process.stderr.write(`TypeDoc and VitePress are not installed: ${INSTALL}\n`);
    process.exit(2);
  }
  const base = process.env.DOCS_BASE ?? "/tutors-mono-repo/";
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).trim(); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own git
  for (const generated of ["content", "dist", ".vitepress/generated"]) rmSync(join(dir, generated), { recursive: true, force: true });

  const packages = readWorkspace(REPO_ROOT);
  const work = mkdtempSync(join(tmpdir(), "tutors-docs-"));
  const symbols = join(work, "symbols.json");
  const plan = { root: REPO_ROOT, entries: packages.flatMap((pkg) => pkg.entryPoints), sourceUrl: `${REPOSITORY}/blob/${commit}`, out: join(dir, "content/api"), symbols };
  execFileSync(process.execPath, ["api.mjs"], { cwd: dir, input: JSON.stringify(plan), stdio: ["pipe", "inherit", "inherit"] });
  const modules = JSON.parse(readFileSync(symbols, "utf8")) as ApiModule[];
  rmSync(work, { recursive: true, force: true });

  const site = readSite(REPO_ROOT, packages, modules, { commit, url: `${SITE_ORIGIN}${base}` });
  writeSite(site, dir);
  write(join(dir, "content/public/requirements/index.html"), renderDashboard(buildDashboard()));

  const vitepress = join(dir, "node_modules/vitepress/bin/vitepress.js");
  const env = { ...process.env, DOCS_BASE: base };
  if (args.includes("--serve")) {
    execFileSync(process.execPath, [vitepress, "dev", "--port", "5179"], { cwd: dir, stdio: "inherit", env });
    return;
  }
  execFileSync(process.execPath, [vitepress, "build"], { cwd: dir, stdio: "inherit", env });
  const markdown = walk(join(dir, "content"), (name) => name.endsWith(".md"));
  for (const file of markdown) cpSync(file, file.replace(join(dir, "content"), join(dir, "dist")));

  const { names, documented } = commentCoverage(modules);
  const summary = `${packages.length} packages, ${names} exported names (${documented} with a doc comment), ${site.components.length} components, ${site.routes.length} routes: ${markdown.length} pages`;
  process.stdout.write(`${summary}\n${join(SITE_DIR, "dist")}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### API site\n\n${summary}\n`, { flag: "a" });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
