// ESLint parser for the Svelte lint pass that needs no `typescript` package.
//
// typescript-eslint parses TypeScript through the TypeScript compiler API, and
// TypeScript 7 has no JS API, so the Svelte pass uses this parser instead: amaro
// (the type stripper Node itself uses) replaces every type annotation with
// spaces, keeping each remaining character at its original offset, and espree
// parses what is left. Locations in reports therefore point at the original
// source. Only syntax-level rules run on this pass; TypeScript-specific rules
// run in oxlint (.oxlintrc.json).
import { transformSync } from "amaro";
import * as espree from "espree";

const TS_FILE = /\.(c|m)?tsx?$/;

function strip(code, filePath) {
  try {
    return transformSync(code, { mode: "strip-only", filename: filePath }).code;
  } catch {
    // strip-only refuses syntax that needs code generation (enums, namespaces,
    // parameter properties). Transform those few files instead; columns on the
    // changed lines may then be off, lines stay put.
    return transformSync(code, { mode: "transform", filename: filePath, sourceMap: false }).code;
  }
}

// `import type { A }` and `import { type A }` would vanish when types are
// stripped, and with them no-unused-vars on unused type imports. Blank out just
// the `type` keyword (same length, so every offset holds) so the binding stays;
// svelte-typescript-plugin's `type-usage` rule marks names used in types.
const TYPE_IMPORT = /\bimport(\s+)type(\s+)(?=[\w${*])/g;
const BRACED_IMPORT = /\bimport\s*\{[^}]*\}/g;
const INLINE_TYPE = /([{,]\s*)type(\s+)(?=[\w$])/g;

export function keepTypeImports(code) {
  return code.replace(TYPE_IMPORT, (_m, a, b) => `import${a}    ${b}`).replace(BRACED_IMPORT, (block) => block.replace(INLINE_TYPE, (_m, a, b) => `${a}    ${b}`));
}

function parseSource(code, options, isTs) {
  const source = isTs ? strip(code, options.filePath ?? "file.ts") : code;
  return espree.parse(source, {
    ecmaVersion: "latest",
    sourceType: options.sourceType ?? "module",
    range: true,
    loc: true,
    tokens: true,
    comment: true
  });
}

/** Parser for .ts/.js files: strips types when the file name is TypeScript. */
export function parseForESLint(code, options = {}) {
  const isTs = TS_FILE.test(options.filePath ?? "");
  return { ast: parseSource(code, options, isTs), visitorKeys: espree.VisitorKeys };
}

/** @public ESLint reads a parser's meta (name, version) for its cache. */
export const meta = { name: "tutors-strip-types-parser", version: "1.0.0" };

/** Parser for `<script lang="ts">` blocks, handed over by svelte-eslint-parser. */
export const typescript = {
  meta: { name: "tutors-strip-types-parser/typescript", version: "1.0.0" },
  parseForESLint(code, options = {}) {
    return { ast: parseSource(keepTypeImports(code), options, true), visitorKeys: espree.VisitorKeys };
  }
};
