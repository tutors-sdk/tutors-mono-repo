// Runs TypeDoc over the entry points `pnpm docs:site` found, and writes a markdown page for every exported name and
// one list of them all. The only file that loads TypeDoc, whose TypeScript 6 is installed in this folder alone.
//
//   node api.mjs < plan.json     { root, entries: [{ file, specifier, module }], sourceUrl, out, symbols }
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Application, Comment, ReflectionKind, TypeScript as ts } from "typedoc";

const plan = JSON.parse(readFileSync(process.stdin.fd, "utf8"));
const app = await Application.bootstrapWithPlugins({
  tsconfig: join(import.meta.dirname, "tsconfig.json"),
  basePath: plan.root,
  plugin: ["typedoc-plugin-markdown"],
  out: plan.out,
  readme: "none",
  // svelte-check and tsc hold the code to TypeScript 7; this only reads it.
  skipErrorChecking: true,
  excludePrivate: true,
  excludeInternal: true,
  logLevel: "Error",
  outputFileStrategy: "members",
  entryFileName: "index",
  hidePageHeader: true,
  hideBreadcrumbs: true,
  parametersFormat: "table",
  interfacePropertiesFormat: "table",
  propertiesFormat: "table",
  typeDeclarationFormat: "table",
  enumMembersFormat: "table",
  tableColumnSettings: { hideSources: true, hideInherited: true, hideOverrides: true, hideModifiers: true },
  expandParameters: true,
  useCodeBlocks: true
});

// The entry points are handed over as parsed files, not as TypeDoc's `entryPoints` globs: each keeps the name the site
// gives it, and TypeDoc's glob walk needs a minimatch older than the one this folder installs for its advisories.
const program = ts.createProgram({
  rootNames: [...app.options.getFileNames(), ...plan.entries.map((entry) => join(plan.root, entry.file))],
  options: app.options.getCompilerOptions(app.logger)
});
const project = app.converter.convert(
  plan.entries.map((entry) => {
    const sourceFile = program.getSourceFile(join(plan.root, entry.file));
    if (!sourceFile) throw new Error(`${entry.file} could not be read`);
    return { displayName: entry.module, program, sourceFile };
  })
);
const moduleNamed = new Map((project.children ?? []).map((module) => [module.name, module]));

for (const reflection of Object.values(project.reflections)) {
  for (const source of reflection.sources ?? []) source.url = `${plan.sourceUrl}/${source.fileName}#L${source.line}`;
}

/** @type {Map<unknown, string>} */
let pageOf = new Map();
app.renderer.postRenderAsyncJobs.push(async ({ pages }) => {
  pageOf = new Map(pages.map((page) => [page.model, page.url]));
});
await app.generateOutputs(project);
if (app.logger.hasErrors()) process.exit(1);

const oneLine = (text) => text.replace(/\s+/g, " ").trim();
const parameters = (signature) =>
  (signature.parameters ?? []).map((p) => `${p.flags.isRest ? "..." : ""}${p.name}${p.flags.isOptional || p.defaultValue !== undefined ? "?" : ""}: ${p.type ?? "any"}`).join(", ");
const typeParameters = (reflection) => (reflection.typeParameters?.length ? `<${reflection.typeParameters.map((p) => p.name).join(", ")}>` : "");
const callable = (name, signature) => `${name}${typeParameters(signature)}(${parameters(signature)}): ${signature.type ?? "void"}`;

function member(child) {
  if (child.signatures?.length) return callable(`${child.name}${child.flags.isOptional ? "?" : ""}`, child.signatures[0]);
  return `${child.name}${child.flags.isOptional ? "?" : ""}: ${child.type ?? child.getSignature?.type ?? "any"}`;
}

function signatureOf(reflection) {
  const { name } = reflection;
  if (reflection.signatures?.length) return reflection.signatures.map((signature) => callable(name, signature)).join("; ");
  const members = (reflection.children ?? []).filter((child) => !child.flags.isPrivate && !child.flags.isInherited);
  if (reflection.kindOf(ReflectionKind.Interface)) return `interface ${name}${typeParameters(reflection)} { ${members.map(member).join("; ")} }`;
  if (reflection.kindOf(ReflectionKind.Class)) return `class ${name}${typeParameters(reflection)} { ${members.map(member).join("; ")} }`;
  if (reflection.kindOf(ReflectionKind.Enum)) return `enum ${name} { ${members.map((child) => child.name).join(", ")} }`;
  if (reflection.kindOf(ReflectionKind.TypeAlias)) return `type ${name}${typeParameters(reflection)} = ${typeText(reflection.type)}`;
  return `${reflection.flags.isConst ? "const" : "let"} ${name}: ${typeText(reflection.type)}`;
}

/** An object type's own members; TypeDoc's toString() says only "Object" for one. */
function typeText(type) {
  const declaration = type?.type === "reflection" ? type.declaration : undefined;
  if (declaration?.children?.length) return `{ ${declaration.children.map(member).join("; ")} }`;
  return String(type ?? "any");
}

/** A comment's first paragraph: the rest is on the name's own page. */
const summaryOf = (reflection) => {
  const comment = reflection.comment ?? reflection.signatures?.find((signature) => signature.comment)?.comment ?? reflection.type?.declaration?.signatures?.[0]?.comment;
  return comment
    ? oneLine(
        Comment.combineDisplayParts(comment.summary)
          .trim()
          .split(/\n\s*\n/, 1)[0]
      )
    : "";
};

const result = plan.entries
  .map((entry) => ({ entry, module: moduleNamed.get(entry.module) }))
  .map(({ entry, module }) => ({
    module: entry.module,
    specifier: entry.specifier,
    file: entry.file,
    summary: module?.comment ? Comment.combineDisplayParts(module.comment.summary).trim() : "",
    exports: (module?.children ?? []).map((child) => {
      const target = child.isReference() ? child.getTargetReflectionDeep() : child;
      const source = target.sources?.[0];
      return {
        name: child.name,
        kind: ReflectionKind.singularString(target.kind).toLowerCase(),
        signature: oneLine(signatureOf(target)),
        summary: summaryOf(target),
        source: source ? `${source.fileName}:${source.line}` : "",
        page: pageOf.get(target) ?? ""
      };
    })
  }));
writeFileSync(plan.symbols, `${JSON.stringify(result, null, 1)}\n`);
