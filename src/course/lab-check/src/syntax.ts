import {
  parse,
  type AnyNode,
  type AssignmentProperty,
  type BlockStatement,
  type ModuleDeclaration,
  type ObjectExpression,
  type Program,
  type Property,
  type SpreadElement,
  type Statement
} from "acorn";

export type TopLevel = Statement | ModuleDeclaration;
export type Member = Property | AssignmentProperty | SpreadElement;

/** The program a piece of JavaScript is, or null when it is not a program on its own. */
export function parseJs(code: string): Program | null {
  try {
    return parse(code, { ecmaVersion: "latest", sourceType: "module", allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true });
  } catch {
    return null;
  }
}

const isNode = (value: unknown): value is AnyNode => typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";

/** Visits a node and everything inside it, passing the nodes around each, outermost first. */
export function walk(node: AnyNode, visit: (node: AnyNode, trail: AnyNode[]) => void, trail: AnyNode[] = []): void {
  visit(node, trail);
  for (const value of Object.values(node).flat()) if (isNode(value)) walk(value, visit, [...trail, node]);
}

export const isImport = (node: AnyNode) => node.type === "ImportDeclaration";

/** The name an object entry goes by, or null for a spread or a computed key. */
export function keyOf(member: Member): string | null {
  if (member.type !== "Property" || member.computed) return null;
  return member.key.type === "Identifier" ? member.key.name : member.key.type === "Literal" ? String(member.key.value) : null;
}

export function kindOf(member: Property | AssignmentProperty): "function" | "object" | "value" {
  if (member.method || /Function/.test(member.value.type)) return "function";
  return member.value.type === "ObjectExpression" ? "object" : "value";
}

export interface Signature {
  /** What the statement calls: "suite", "server.route". */
  callee: string | null;
  full: string;
}

const text = (node: AnyNode, source: string) => source.slice(node.start, node.end);

/** Ignores layout and comments on their own line, so the same code laid out differently counts as the same. */
export function squash(code: string): string {
  return code
    .replace(/^[ \t]*\/\/.*$/gm, "")
    .replace(/\s+/g, "")
    .replace(/,(?=[}\])])/g, "")
    .replace(/;(?=\})/g, "");
}

/** What keeps a statement the same statement when its contents change: a call with its first argument, or a name. */
export function signature(node: TopLevel, source: string): Signature {
  if (node.type === "ExpressionStatement") {
    const expression = node.expression.type === "AwaitExpression" ? node.expression.argument : node.expression;
    if (expression.type === "CallExpression") {
      const callee = text(expression.callee, source);
      const [first] = expression.arguments;
      const argument = first?.type === "Literal" ? String(first.value) : first?.type === "Identifier" ? first.name : "";
      return { callee, full: `${callee}(${argument}` };
    }
  }
  if (node.type === "VariableDeclaration") return { callee: null, full: `var ${node.declarations.map((declaration) => text(declaration.id, source)).join()}` };
  if (node.type === "FunctionDeclaration") return { callee: null, full: `function ${node.id.name}` };
  if (node.type === "ExportNamedDeclaration" && node.declaration) return signature(node.declaration, source);
  if (node.type === "ExportDefaultDeclaration") return { callee: null, full: "export default" };
  return { callee: null, full: squash(text(node, source)) };
}

/** The function body or object inside a statement, where its contents live. */
export function innerOf(node: AnyNode | null | undefined): BlockStatement | ObjectExpression | null {
  if (!node) return null;
  switch (node.type) {
    case "BlockStatement":
    case "ObjectExpression":
      return node;
    case "CallExpression":
      return innerOf(node.arguments.findLast((argument) => /Function|ObjectExpression/.test(argument.type)));
    case "VariableDeclaration":
      return innerOf(node.declarations[0].init);
    case "FunctionDeclaration":
    case "FunctionExpression":
    case "ArrowFunctionExpression":
      return innerOf(node.body);
    case "Property":
      return innerOf(node.value);
    case "ExpressionStatement":
      return innerOf(node.expression);
    case "AwaitExpression":
      return innerOf(node.argument);
    case "ExportNamedDeclaration":
      return innerOf(node.declaration);
    default:
      return null;
  }
}

export function indentAt(source: string, at: number): string {
  const line = source.slice(source.lastIndexOf("\n", at - 1) + 1, at);
  return /^\s*/.exec(line)![0];
}

/** A node's code moved to another indent, keeping its shape. The first line takes none: it goes where the cursor is. */
export function moved(source: string, node: { start: number; end: number }, indent: string): string {
  const own = indentAt(source, node.start).length;
  return source
    .slice(node.start, node.end)
    .split("\n")
    .map((line, i) => (i === 0 ? line : indent + line.slice(Math.min(own, line.length - line.trimStart().length))))
    .join("\n");
}

export const splice = (source: string, from: number, to: number, put: string) => source.slice(0, from) + put + source.slice(to);
