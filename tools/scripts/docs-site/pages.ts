/**
 * The pages of the API site that TypeDoc does not write, and the two files an AI agent starts from: llms.txt (every
 * package, one link each) and map.json (every name, with its import, signature and source line). Everything is
 * markdown, so the site and an agent read the same text.
 */
import { posix } from "node:path";
import { byCodeUnit } from "../lib/order.mjs";
import type { ComponentDoc } from "./components.ts";
import type { Route } from "./routes.ts";
import { AREAS, type Area, type ComponentFile, type EntryPoint, type WorkspacePackage } from "./workspace.ts";

/** One exported name, as tools/docs-site/api.mjs reads it from TypeDoc. */
export interface ApiExport {
  name: string;
  kind: string;
  signature: string;
  summary: string;
  /** `src/course/rules/src/validate.ts:39` */
  source: string;
  /** Its page, under /api. A name that is exported twice has one page. */
  page: string;
}

export interface ApiModule {
  module: string;
  specifier: string;
  file: string;
  summary: string;
  exports: ApiExport[];
}

export interface Site {
  version: string;
  commit: string;
  /** `https://github.com/<owner>/<repo>` */
  repository: string;
  /** `https://<owner>.github.io/<repo>/`, with its last slash. */
  url: string;
  packages: WorkspacePackage[];
  modules: ApiModule[];
  components: (ComponentFile & ComponentDoc)[];
  routes: Route[];
}

/** Site-relative path to markdown, for every page this file writes. */
export type Pages = Map<string, string>;

const AREA_TEXT: Record<Area, string> = {
  course: "What a course is, and the tools that make one",
  platform: "What every app needs and no feature owns",
  services: "Behaviour and integrations: course loading, data, time, presence, sign-in",
  ui: "Svelte components, themes and styles",
  apps: "What people run"
};

/** Kinds in the order a page lists them. */
const KINDS: [kind: string, heading: string][] = [
  ["function", "Functions"],
  ["class", "Classes"],
  ["interface", "Interfaces"],
  ["type alias", "Types"],
  ["enumeration", "Enumerations"],
  ["variable", "Values"]
];
const LONGEST_SIGNATURE = 400;
const LONGEST_SUMMARY = 300;

const cut = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);
const cell = (text: string) => text.replace(/\s+/g, " ").replace(/(?<!\\)\|/g, "\\|");
/** Inline code, fenced by one more backtick than the text holds in a row. */
const code = (text: string) => {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return longest ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
};
/** `{@link Name}` and `{@link Name | words}`, which only TypeDoc's own pages resolve. */
const plain = (text: string) =>
  text.replace(/\{@link(?:code|plain)?\s([^}]*)\}/g, (_, inside: string) => {
    const [target, ...words] = inside.trim().split(/[\s|]+/);
    return words.join(" ") || target;
  });
/** The whole sentences of a summary that fit in a table; the name's own page has the rest. */
export function brief(summary: string): string {
  const text = plain(summary);
  if (text.length <= LONGEST_SUMMARY) return text;
  const sentence = Math.max(...[". ", "? ", "! ", ": "].map((end) => text.lastIndexOf(end, LONGEST_SUMMARY)));
  const kept = sentence > 0 ? text.slice(0, sentence + 1) : cut(text, LONGEST_SUMMARY);
  // Half a code span would swallow the signature after it.
  return (kept.match(/`/g)?.length ?? 0) % 2 === 0 ? kept : kept.replaceAll("`", "");
}
const linkTo = (from: string, to: string) => {
  const path = posix.relative(posix.dirname(from), to);
  return path.startsWith(".") ? path : `./${path}`;
};

export const packagePage = (pkg: Pick<WorkspacePackage, "slug">): string => `api/${pkg.slug}/index.md`;
const componentPage = (component: Pick<ComponentFile, "specifier">) => `api/${component.specifier.replace(/^@tutors\//, "").replace(/\.svelte$/, "")}.md`;

/** A name in TypeDoc's `default` page stands for the module's default export. */
export function importOf(specifier: string, { name, kind }: Pick<ApiExport, "name" | "kind">): string {
  const type = kind === "interface" || kind === "type alias" ? "type " : "";
  if (name !== "default") return `import ${type}{ ${name} } from "${specifier}"`;
  const [first, ...rest] = (specifier.split("/").at(-1) ?? "").split(/\W/).filter(Boolean);
  return `import ${first}${rest.map((word) => word[0].toUpperCase() + word.slice(1)).join("")} from "${specifier}"`;
}

const sourceLink = (site: Site, source: string) => {
  const [file, line] = source.split(":");
  return `[${source}](${site.repository}/blob/${site.commit}/${encodeURI(file)}${line ? `#L${line}` : ""})`;
};

/** docs/ARCHITECTURE.md's own links, from the site. */
const describe = (site: Site, text: string) =>
  text.replace(/\]\((?!https?:)([^)]+)\)/g, (_, target: string) => `](${site.repository}/blob/${site.commit}/${posix.join("docs", target)})`);

function exportTables(from: string, module: ApiModule): string[] {
  return KINDS.flatMap(([kind, heading]) => {
    const names = module.exports.filter((entry) => entry.kind === kind).sort((a, b) => byCodeUnit(a.name, b.name));
    if (names.length === 0) return [];
    const rows = names.map((entry) => {
      const words = [brief(entry.summary), code(cut(entry.signature, LONGEST_SIGNATURE))].filter(Boolean).join("<br>");
      return `| [${entry.name.replace(/[\\_]/g, "\\$&")}](${linkTo(from, `api/${entry.page}`)}) | ${cell(words)} |`;
    });
    return [`**${heading}**`, "", "| Name | What it is |", "| --- | --- |", ...rows, ""];
  });
}

function moduleSection(from: string, module: ApiModule): string[] {
  const nothing = module.exports.length === 0 ? ["It exports nothing: importing it runs it.", ""] : [];
  return [`## ${code(module.specifier)}`, "", ...(module.summary ? [plain(module.summary), ""] : []), ...nothing, ...exportTables(from, module)];
}

function renderPackage(site: Site, pkg: WorkspacePackage): string {
  const page = packagePage(pkg);
  const bySlug = new Map(site.packages.map((other) => [other.name, other]));
  const names = (list: string[]) =>
    list
      .map((name) => bySlug.get(name))
      .filter((other) => other !== undefined)
      .map((other) => `[${other.name}](${linkTo(page, packagePage(other))})`)
      .join(", ") || "none";
  const modules = site.modules.filter((module) => pkg.entryPoints.some((entry) => entry.module === module.module));
  const components = site.components.filter((component) => pkg.components.some(({ specifier }) => specifier === component.specifier));
  const routes = pkg.area === "apps" ? site.routes.filter((route) => route.file.startsWith(`${pkg.path}/`)) : [];
  return [
    `# ${pkg.name}`,
    "",
    describe(site, pkg.description),
    "",
    `- **Folder:** [${pkg.path}](${site.repository}/tree/${site.commit}/${pkg.path})`,
    `- **Area:** ${pkg.area}`,
    `- **Uses:** ${names(pkg.dependsOn)}`,
    ...(pkg.area === "apps" ? [] : [`- **Used by:** ${names(pkg.usedBy)}`]),
    "",
    ...modules.flatMap((module) => moduleSection(page, module)),
    ...(components.length
      ? [
          "## Components",
          "",
          "| Component | Props |",
          "| --- | --- |",
          ...components.map((component) => {
            const props = component.props.map((prop) => code(`${prop.name}${prop.required ? "" : "?"}${prop.type ? `: ${prop.type}` : ""}`)).join(", ");
            const words = [component.description, props].filter(Boolean).join("<br>");
            return `| [${component.specifier.split("/").slice(2).join("/")}](${linkTo(page, componentPage(component))}) | ${cell(words) || "none"} |`;
          }),
          ""
        ]
      : []),
    ...(routes.length
      ? [
          "## Routes",
          "",
          "| Route | Answers | What it does | Source |",
          "| --- | --- | --- | --- |",
          ...routes.map((route) => `| ${code(route.path)} | ${route.methods.join(", ") || "page"} | ${cell(route.description)} | ${sourceLink(site, route.file)} |`),
          ""
        ]
      : [])
  ].join("\n");
}

function renderComponent(site: Site, component: ComponentFile & ComponentDoc): string {
  const name =
    component.specifier
      .split("/")
      .at(-1)
      ?.replace(/\.svelte$/, "") ?? "";
  const rows = component.props.map(
    (prop) =>
      `| ${code(prop.name)} | ${prop.type ? cell(code(prop.type)) : "not typed"} | ${prop.required ? "yes" : "no"} | ${prop.default ? cell(code(cut(prop.default, 120))) : ""} | ${cell([prop.bindable ? "Bindable." : "", prop.description].filter(Boolean).join(" "))} |`
  );
  return [
    `# Component: ${name}`,
    "",
    "```ts",
    `import ${name} from "${component.specifier}";`,
    "```",
    "",
    `Defined in: ${sourceLink(site, component.file)}`,
    "",
    ...(component.description ? [component.description, ""] : []),
    "## Props",
    "",
    ...(rows.length ? ["| Prop | Type | Required | Default | Description |", "| --- | --- | --- | --- | --- |", ...rows] : ["It takes no props."]),
    "",
    ...(component.alsoAccepts.length ? [`It also accepts the props of ${component.alsoAccepts.map(code).join(", ")}.`, ""] : [])
  ].join("\n");
}

const packagesIn = (site: Site, area: Area) => site.packages.filter((pkg) => pkg.area === area);

export interface Coverage {
  names: number;
  documented: number;
}

/** How many exported names say what they are for. A name exported twice counts once. */
export function commentCoverage(modules: ApiModule[]): Coverage {
  const names = new Map(modules.flatMap((module) => module.exports.map((entry) => [entry.page, entry.summary !== ""] as const)));
  return { names: names.size, documented: [...names.values()].filter(Boolean).length };
}

function renderHome(site: Site): string {
  const { names, documented } = commentCoverage(site.modules);
  return [
    "# Tutors API",
    "",
    `Every package, exported name, Svelte component and route in [the Tutors repository](${site.repository}), generated from the code at [${site.commit.slice(0, 7)}](${site.repository}/commit/${site.commit}) (after release ${site.version}).`,
    "",
    "Code imports from its own area or one to its left:",
    "",
    "```",
    AREAS.join(" ← "),
    "```",
    "",
    ...AREAS.flatMap((area) => [
      `## ${area}`,
      "",
      `${AREA_TEXT[area]}.`,
      "",
      "| Package | What it does |",
      "| --- | --- |",
      ...packagesIn(site, area).map((pkg) => `| [${pkg.name}](${linkTo("index.md", packagePage(pkg))}) | ${cell(describe(site, pkg.description))} |`),
      ""
    ]),
    "## For AI agents",
    "",
    `- [llms.txt](${site.url}llms.txt) lists every package with a link to its page as markdown. Start there.`,
    `- [map.json](${site.url}map.json) holds every exported name with its import, signature, summary and source line.`,
    `- [llms-full.txt](${site.url}llms-full.txt) is every package page in one file.`,
    "- Every page of this site is also markdown: change `.html` in its address to `.md`.",
    "",
    "## How complete it is",
    "",
    `${documented} of the ${names} exported names have a doc comment. The others show only their signature: a \`/** ... */\` above the export in the source is what fills their page.`,
    ""
  ].join("\n");
}

/** https://llmstxt.org: a title, a summary, then lists of links. */
export function renderLlms(site: Site): string {
  const page = (path: string) => `${site.url}${path}`;
  return [
    "# Tutors",
    "",
    "> The Tutors repository: an open-source course reader and the tools that make a course, in TypeScript and Svelte 5. This file maps its code, generated from the source.",
    "",
    `Source: ${site.repository} at commit ${site.commit}, after release ${site.version}. Product code is under src/ in five areas, and imports only from its own area or one to its left: ${AREAS.join(" ← ")}.`,
    "",
    "Each link below is a package's page as markdown: what it uses, what uses it, and every name it exports with its signature. Each name there links to its own page. To find a name without knowing its package, search map.json.",
    "",
    ...AREAS.flatMap((area) => [
      `## src/${area}`,
      "",
      ...packagesIn(site, area).map((pkg) => `- [${pkg.name}](${page(packagePage(pkg))}): ${describe(site, pkg.description)}`),
      ""
    ]),
    "## Whole-repository files",
    "",
    `- [map.json](${page("map.json")}): every package, exported name, component and route, with imports, signatures and source lines`,
    `- [llms-full.txt](${page("llms-full.txt")}): every package page above in one file`,
    `- [Requirements](${page("requirements/index.html")}): every EARS Rule the product is held to and what proves it`,
    "",
    "## Written guides",
    "",
    ...(
      [
        ["AGENTS.md", "how to make a change here: branches, checks, hazards"],
        ["docs/ARCHITECTURE.md", "why the code is laid out this way, and how data flows"],
        ["docs/COURSE-PAGE-WALKTHROUGH.md", "one course page from URL to screen, file by file"]
      ] as const
    ).map(([file, what]) => `- [${file}](${site.repository}/raw/${site.commit}/${file}): ${what}`),
    ""
  ].join("\n");
}

/** map.json: the same facts as the pages, for a program or an agent to search. */
export function buildMap(site: Site) {
  const page = (path: string) => `${site.url}${path}`;
  return {
    repository: site.repository,
    commit: site.commit,
    version: site.version,
    areas: AREAS,
    packages: site.packages.map((pkg) => ({
      name: pkg.name,
      area: pkg.area,
      path: pkg.path,
      description: describe(site, pkg.description),
      uses: pkg.dependsOn,
      usedBy: pkg.usedBy,
      page: page(packagePage(pkg)),
      exports: site.modules
        .filter((module) => pkg.entryPoints.some((entry) => entry.module === module.module))
        .flatMap((module) =>
          module.exports.map((entry) => ({
            name: entry.name,
            kind: entry.kind,
            import: importOf(module.specifier, entry),
            signature: cut(entry.signature, LONGEST_SIGNATURE),
            summary: plain(entry.summary),
            source: entry.source,
            page: page(`api/${entry.page}`)
          }))
        ),
      components: site.components
        .filter((component) => pkg.components.some(({ specifier }) => specifier === component.specifier))
        .map((component) => ({
          name: component.specifier,
          description: component.description,
          props: component.props.map(({ name, type, required }) => ({ name, type, required })),
          source: component.file,
          page: page(componentPage(component))
        })),
      routes:
        pkg.area === "apps"
          ? site.routes.filter((route) => route.file.startsWith(`${pkg.path}/`)).map(({ path, methods, description, file }) => ({ path, methods, description, source: file }))
          : []
    }))
  };
}

export function renderPages(site: Site): Pages {
  const pages: Pages = new Map([["index.md", renderHome(site)]]);
  const mainModules = new Set(site.packages.map((pkg) => pkg.slug));
  for (const module of site.modules.filter((entry) => !mainModules.has(entry.module))) {
    const page = `api/${module.module}/index.md`;
    pages.set(page, [`# ${module.specifier}`, "", ...moduleSection(page, module).slice(2)].join("\n"));
  }
  for (const pkg of site.packages) pages.set(packagePage(pkg), renderPackage(site, pkg));
  for (const component of site.components) pages.set(componentPage(component), renderComponent(site, component));
  return pages;
}

export function renderLlmsFull(site: Site, pages: Pages): string {
  return [renderLlms(site), ...site.packages.map((pkg) => pages.get(packagePage(pkg)))].join("\n---\n\n");
}

/** TypeDoc's page for a name, with how to import it and a way back to its package. */
export function withImport(markdown: string, page: string, entry: EntryPoint, name: Pick<ApiExport, "name" | "kind">, pkg: WorkspacePackage): string {
  const end = markdown.indexOf("\n");
  return `${markdown.slice(0, end)}\n\nIn [${pkg.name}](${linkTo(page, packagePage(pkg))}).\n\n\`\`\`ts\n${importOf(entry.specifier, name)};\n\`\`\`\n${markdown.slice(end)}`;
}

export interface SidebarItem {
  text: string;
  link?: string;
  collapsed?: boolean;
  items?: SidebarItem[];
}

/** VitePress's sidebars: the packages everywhere, and inside a package its own names above them. */
export function buildSidebar(site: Site): Record<string, SidebarItem[]> {
  const link = (page: string) => `/${page.replace(/(?:index)?\.md$/, "")}`;
  const areas = (collapsed: boolean): SidebarItem[] =>
    AREAS.map((area) => ({ text: `src/${area}`, collapsed, items: packagesIn(site, area).map((pkg) => ({ text: pkg.name, link: link(packagePage(pkg)) })) }));
  const inside = site.packages.map((pkg): [string, SidebarItem[]] => {
    const own = new Map(
      site.modules
        .filter((module) => pkg.entryPoints.some((entry) => entry.module === module.module))
        .flatMap((module) => module.exports.map((entry) => [entry.page, entry] as const))
    );
    const kinds = KINDS.map(([kind, text]) => ({
      text,
      collapsed: false,
      items: [...own.values()]
        .filter((entry) => entry.kind === kind && entry.page.startsWith(`${pkg.slug}/`))
        .sort((a, b) => byCodeUnit(a.name, b.name))
        .map((entry) => ({ text: entry.name, link: link(`api/${entry.page}`) }))
    }));
    const components = {
      text: "Components",
      collapsed: false,
      items: site.components
        .filter((component) => pkg.components.some(({ specifier }) => specifier === component.specifier))
        .map((component) => ({
          text:
            component.specifier
              .split("/")
              .at(-1)
              ?.replace(/\.svelte$/, "") ?? "",
          link: link(componentPage(component))
        }))
    };
    return [`/api/${pkg.slug}/`, [{ text: pkg.name, link: link(packagePage(pkg)) }, ...[...kinds, components].filter((group) => group.items.length > 0), ...areas(true)]];
  });
  return { ...Object.fromEntries(inside), "/": areas(false) };
}
