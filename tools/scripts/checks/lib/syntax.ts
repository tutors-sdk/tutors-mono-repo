/**
 * Reading TypeScript source as a syntax tree, for the checks that look at code
 * (data-schema, observability, security, suite-health) and the tests that look
 * at imports. It uses oxc-parser, which parses TypeScript itself, so no check
 * depends on the TypeScript compiler's JS API (TypeScript 7 has none).
 *
 * Nodes are ESTree / TS-ESTree shaped, with `start` and `end` offsets into the
 * text; `walk` sets `parent` on each node it visits.
 */
import { parseSync, visitorKeys, type Node, type ObjectPropertyKind, type Program } from "oxc-parser";

export type { Node, Program };

/**
 * Parses TypeScript (or JavaScript) as a module. Like the compiler's
 * `createSourceFile`, it never throws: a file with syntax errors gives the
 * statements oxc could recover, which may be none.
 */
export function parseModule(fileName: string, text: string): Program {
  const name = /\.[cm]?[jt]sx?$/.test(fileName) ? fileName.replace(/\.([cm]?)js(x?)$/, ".$1ts$2") : `${fileName}.ts`;
  return parseSync(name, text, { lang: name.endsWith("x") ? "tsx" : "ts", sourceType: "module", astType: "ts" }).program;
}

/** Visits every node depth-first, parents before children, setting `parent` as it goes. */
export function walk(root: Node, enter: (node: Node, parent: Node | undefined) => void): void {
  const visit = (node: Node, parent: Node | undefined) => {
    (node as { parent?: Node }).parent = parent;
    enter(node, parent);
    for (const key of visitorKeys[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) {
        for (const item of child) if (item && typeof item === "object" && "type" in item) visit(item as Node, node);
      } else if (child && typeof child === "object" && "type" in child) {
        visit(child as Node, node);
      }
    }
  };
  visit(root, undefined);
}

/** 1-based line of an offset. */
export function lineOf(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** The source text of a node. */
export function textOf(text: string, node: Node): string {
  return text.slice(node.start, node.end);
}

/** The value of a string literal or of a template literal with no `${}` (the compiler's isStringLiteralLike). */
export function stringValue(node: Node | null | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? undefined;
  return undefined;
}

/** A plain string literal's value, not a template (the compiler's isStringLiteral). */
export function plainStringValue(node: Node | null | undefined): string | undefined {
  return node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined;
}

/** The name of an identifier, or undefined. */
export function identifierName(node: Node | null | undefined): string | undefined {
  return node?.type === "Identifier" ? node.name : undefined;
}

/** `a.b` (not `a[b]`): the property name, or undefined. */
export function memberName(node: Node | null | undefined): string | undefined {
  return node?.type === "MemberExpression" && !node.computed ? identifierName(node.property as Node) : undefined;
}

/** An object literal member's name when it is an identifier or a string literal, else "?" (spread, computed, numeric). */
export function propertyKeyName(property: ObjectPropertyKind): string {
  if (property.type !== "Property" || property.computed) return "?";
  const key = property.key as Node;
  return identifierName(key) ?? plainStringValue(key) ?? "?";
}
