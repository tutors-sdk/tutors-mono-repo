// TypeScript awareness for the ESLint pass over .svelte files, without the
// `typescript` package.
//
// The strip-types parser (strip-types-parser.mjs) hands ESLint JavaScript with
// the types blanked out, so two things it cannot see are recovered here from
// Svelte's own compiler, which parses TypeScript in scripts and templates:
//
// - `type-usage`: a name used only in a type position (`let w: PDFWorker`)
//   still counts as used, so no-unused-vars keeps the meaning it had under
//   typescript-eslint, including for type-only imports.
// - `no-non-null-asserted-optional-chain` and `no-explicit-any` in template
//   expressions (`{a?.b!}`), which oxlint does not see because it lints only the
//   script blocks of a .svelte file.
import { parse } from "svelte/compiler";

const SKIP = new Set(["parent", "metadata", "loc", "start", "end"]);

function walk(node, visit, parent = null) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit, parent);
    return;
  }
  if (typeof node.type === "string") visit(node, parent);
  for (const key of Object.keys(node)) {
    if (!SKIP.has(key)) walk(node[key], visit, typeof node.type === "string" ? node : parent);
  }
}

function leftmost(name) {
  let node = name;
  while (node && node.type === "TSQualifiedName") node = node.left;
  while (node && node.type === "MemberExpression") node = node.object;
  return node && node.type === "Identifier" ? node.name : undefined;
}

/** Names referenced from type positions anywhere in the component. */
export function typeReferences(ast) {
  const names = new Set();
  walk(ast, (node) => {
    let name;
    if (node.type === "TSTypeReference") name = leftmost(node.typeName);
    else if (node.type === "TSTypeQuery") name = leftmost(node.exprName);
    else if (node.type === "TSInterfaceHeritage" || node.type === "TSClassImplements" || node.type === "TSExpressionWithTypeArguments") name = leftmost(node.expression);
    if (name) names.add(name);
  });
  return names;
}

const parsed = new WeakMap();

function svelteAst(context) {
  const { sourceCode } = context;
  if (!parsed.has(sourceCode)) {
    let ast = null;
    try {
      ast = parse(sourceCode.text, { modern: true, filename: context.filename });
    } catch {
      // The Svelte rules already report files the compiler cannot read.
    }
    parsed.set(sourceCode, ast);
  }
  return parsed.get(sourceCode);
}

const isOptionalChain = (node) => node.type === "ChainExpression" || ((node.type === "MemberExpression" || node.type === "CallExpression") && node.optional === true);

const typeUsage = {
  meta: {
    type: "problem",
    docs: { description: "Count names used only in TypeScript type positions as used" },
    schema: []
  },
  create(context) {
    return {
      Program(program) {
        const ast = svelteAst(context);
        if (!ast) return;
        for (const name of typeReferences(ast)) context.sourceCode.markVariableAsUsed(name, program);
      }
    };
  }
};

const nonNullOptionalChain = {
  meta: {
    type: "problem",
    docs: { description: "Disallow a non-null assertion after an optional chain in Svelte template expressions" },
    messages: {
      noNonNull: "Optional chain expressions can return undefined by design - using a non-null assertion is unsafe and wrong."
    },
    schema: []
  },
  create(context) {
    return {
      "Program:exit"() {
        const ast = svelteAst(context);
        if (!ast) return;
        walk(ast.fragment, (node) => {
          if (node.type === "TSNonNullExpression" && isOptionalChain(node.expression)) {
            context.report({
              loc: {
                start: context.sourceCode.getLocFromIndex(node.start),
                end: context.sourceCode.getLocFromIndex(node.end)
              },
              messageId: "noNonNull"
            });
          }
        });
      }
    };
  }
};

const explicitAny = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow `any` in Svelte template expressions" },
    messages: { unexpectedAny: "Unexpected any. Specify a different type." },
    schema: []
  },
  create(context) {
    return {
      "Program:exit"() {
        const ast = svelteAst(context);
        if (!ast) return;
        walk(ast.fragment, (node) => {
          if (node.type === "TSAnyKeyword") {
            context.report({
              loc: {
                start: context.sourceCode.getLocFromIndex(node.start),
                end: context.sourceCode.getLocFromIndex(node.end)
              },
              messageId: "unexpectedAny"
            });
          }
        });
      }
    };
  }
};

export default {
  meta: { name: "tutors-svelte-typescript", version: "1.0.0" },
  rules: {
    "type-usage": typeUsage,
    "no-non-null-asserted-optional-chain": nonNullOptionalChain,
    "no-explicit-any": explicitAny
  }
};
