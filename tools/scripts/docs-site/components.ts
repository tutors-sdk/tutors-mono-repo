/**
 * A Svelte component as the API site documents it: its props, read from the type its `$props()` is given, and its
 * `<!-- @component -->` comment. TypeDoc does not read .svelte files, so this asks Svelte's own parser.
 */
import { parse } from "svelte/compiler";

export interface Prop {
  name: string;
  /** As written in the source; "" where the component gives its props no type. */
  type: string;
  required: boolean;
  bindable: boolean;
  /** The default, as written, or "". */
  default: string;
  description: string;
}

export interface ComponentDoc {
  description: string;
  props: Prop[];
  /** Types the props are taken from besides the ones listed, `HTMLAttributes<HTMLElement>`. */
  alsoAccepts: string[];
}

/** The parts of Svelte's syntax tree this reads. */
interface Node {
  type: string;
  start: number;
  end: number;
  leadingComments?: { type: string; value: string }[];
  [field: string]: unknown;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** A comment's words, without its stars, its `@component` tag or the indentation of its lines. */
const commentText = (value: string) =>
  oneLine(
    value
      .split("\n")
      .map((line) => line.trim().replace(/^\*+\s?/, ""))
      .join(" ")
      .replace(/^\s*@component\b/, "")
  );

const docComment = (node: Node): string => {
  const comment = node.leadingComments?.at(-1);
  return comment && (comment.type === "Line" || comment.value.startsWith("*")) ? commentText(comment.value) : "";
};

const nodes = (value: unknown): Node[] => (Array.isArray(value) ? (value as (Node | null)[]).filter((node): node is Node => node !== null) : []);
const nameOf = (value: unknown): string => {
  const node = value as { name?: string; value?: unknown } | undefined;
  return node?.name ?? String(node?.value ?? "");
};

export function readComponent(source: string): ComponentDoc {
  const ast = parse(source, { modern: true }) as unknown as {
    fragment: { nodes: Node[] };
    instance: { content: { body: Node[] } } | null;
    module: { content: { body: Node[] } } | null;
  };
  const statements = [...(ast.module?.content.body ?? []), ...(ast.instance?.content.body ?? [])].map((node) =>
    node.type === "ExportNamedDeclaration" && node.declaration ? (node.declaration as Node) : node
  );
  const text = (node: unknown) => oneLine(source.slice((node as Node).start, (node as Node).end));
  const declared = new Map(statements.filter((node) => node.type === "TSInterfaceDeclaration" || node.type === "TSTypeAliasDeclaration").map((node) => [nameOf(node.id), node]));

  const typed = new Map<string, Pick<Prop, "type" | "required" | "description">>();
  const alsoAccepts: string[] = [];

  /** Adds the members of a props type, following a name declared in this file. */
  const readType = (type: Node): void => {
    if (type.type === "TSTypeLiteral") return nodes(type.members).forEach(readMember);
    if (type.type === "TSIntersectionType") return nodes(type.types).forEach(readType);
    const local = type.type === "TSTypeReference" ? declared.get(nameOf(type.typeName)) : undefined;
    if (!local) return void alsoAccepts.push(text(type));
    if (local.type === "TSTypeAliasDeclaration") return readType(local.typeAnnotation as Node);
    nodes(local.extends).forEach((parent) => alsoAccepts.push(text(parent)));
    nodes((local.body as Node).body).forEach(readMember);
  };
  const readMember = (member: Node): void => {
    if (member.type !== "TSPropertySignature" && member.type !== "TSMethodSignature") return;
    const annotation = member.typeAnnotation as { typeAnnotation: Node } | undefined;
    typed.set(nameOf(member.key), {
      type: member.type === "TSPropertySignature" && annotation ? text(annotation.typeAnnotation) : text(member),
      required: member.optional !== true,
      description: docComment(member)
    });
  };

  const call = statements
    .filter((node) => node.type === "VariableDeclaration")
    .flatMap((node) => nodes(node.declarations))
    .find((node) => (node.init as Node | null)?.type === "CallExpression" && nameOf((node.init as { callee?: unknown }).callee) === "$props");
  const pattern = call?.id as Node | undefined;
  const annotation = (pattern?.typeAnnotation as { typeAnnotation: Node } | undefined)?.typeAnnotation;
  if (annotation) readType(annotation);

  const destructured = nodes(pattern?.properties).filter((property) => property.type === "Property");
  const defaults = new Map(
    destructured.map((property) => {
      const value = property.value as Node;
      const given = value.type === "AssignmentPattern" ? (value.right as Node) : undefined;
      const bindable = given?.type === "CallExpression" && nameOf(given.callee) === "$bindable";
      const fallback = bindable ? nodes(given.arguments)[0] : given;
      return [nameOf(property.key), { bindable, hasDefault: given !== undefined && (!bindable || fallback !== undefined), default: fallback ? text(fallback) : "" }] as const;
    })
  );

  const names = [...new Set([...typed.keys(), ...defaults.keys()])];
  // Svelte's own convention: other comments in the markup explain the line under them, not the component.
  const comment = ast.fragment.nodes.find((node) => node.type === "Comment" && /^\s*@component\b/.test(String(node.data)));
  return {
    description: comment ? commentText(String(comment.data)) : "",
    props: names.map((name) => {
      const type = typed.get(name);
      const value = defaults.get(name);
      return {
        name,
        type: type?.type ?? "",
        required: type ? type.required && !value?.hasDefault : !value?.hasDefault,
        bindable: value?.bindable ?? false,
        default: value?.default ?? "",
        description: type?.description ?? ""
      };
    }),
    alsoAccepts
  };
}
