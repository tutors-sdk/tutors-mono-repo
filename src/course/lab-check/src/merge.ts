/**
 * Works out what a student would do with a piece of code from the notes: whether it is the whole file, something
 * already there, or a fragment that replaces or joins what they have. Text in, text out; null when it has no sensible
 * place, so the caller can say so instead of guessing.
 */
import type { ArrayExpression, AssignmentProperty, ObjectExpression, Program, Property } from "acorn";
import { indentAt, innerOf, isImport, keyOf, kindOf, moved, parseJs, signature, splice, squash, walk, type Member, type TopLevel } from "./syntax.ts";

export interface Merged {
  text: string;
  how: "same" | "whole" | "edited";
  /** Where the last new statement ended, so the next fragment can follow it. */
  at?: number | null;
}

export interface MergeOptions {
  near?: string;
  cursor?: number | null;
  /** Whether code with no counterpart in the file may be added to it. */
  addNew?: boolean;
}

type Settled = Required<MergeOptions>;

/** A line of dots, which authors use for "the rest stays as it is". */
const isGap = (line: string) => /^(?:\/\/|#|<!--)?\s*(?:\.\.\.|…)\s*(?:-->)?$/.test(line.trim());
export const hasGap = (code: string) => code.split("\n").some(isGap);

const GAP = "__THE_REST__";

/** A piece of code split at its lines of dots. */
export function chunks(code: string): string[] {
  const out: string[][] = [[]];
  for (const line of code.split("\n")) {
    if (isGap(line)) out.push([]);
    else out.at(-1)!.push(line);
  }
  return out.map((lines) => lines.join("\n")).filter((chunk) => chunk.trim());
}

/** A line without what is inside its strings or its comment, whose brackets open and close nothing. */
function punctuation(line: string): string {
  let out = "";
  let quote = "";
  let escaped = false;
  for (const c of line) {
    if (quote) {
      if (c === quote && !escaped) quote = "";
      escaped = c === "\\" && !escaped;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    out += c;
    if (out.endsWith("//")) return out.slice(0, -2);
  }
  return out;
}

/**
 * Turns a line of dots inside a function, object or list into a marker that parses, since there it means "leave what is
 * there". One at the outer level only separates pieces, so it goes.
 */
function markGaps(code: string): string {
  const open: string[] = [];
  const out: string[] = [];
  const marks: Record<string, string> = { block: `${GAP};`, object: `${GAP}: 0,`, list: `${GAP},` };
  let last = "";
  for (const line of code.split("\n")) {
    if (isGap(line)) {
      const mark = marks[open.at(-1) ?? ""];
      if (mark) out.push(mark);
      continue;
    }
    out.push(line);
    for (const c of punctuation(line)) {
      if (c === "{") open.push(last === ")" || last === ">" ? "block" : "object");
      else if (c === "[") open.push("list");
      else if (c === "(") open.push("call");
      else if (c === "}" || c === "]" || c === ")") open.pop();
      if (c.trim()) last = c;
    }
  }
  return out.join("\n");
}

interface Edit {
  from: number;
  to: number;
  put: string;
}
interface Piece {
  source: string;
  node: TopLevel | Member;
}

const code = ({ source, node }: Piece) => source.slice(node.start, node.end);

/** Collects the edits that work a statement with gaps into the full one it stands for; false when that can't be done safely. */
function fold(mine: Piece, theirs: Piece, edits: Edit[]): boolean {
  const { source, node } = mine;
  if (!code(theirs).includes(GAP)) {
    if (squash(code(theirs)) !== squash(code(mine))) edits.push({ from: node.start, to: node.end, put: moved(theirs.source, theirs.node, indentAt(source, node.start)) });
    return true;
  }
  const into = innerOf(node);
  const part = innerOf(theirs.node);
  if (!into || !part || into.type !== part.type) return false;
  const block = into.type === "BlockStatement";
  const own: Piece["node"][] = into.type === "BlockStatement" ? into.body : into.properties;
  const items: Piece["node"][] = part.type === "BlockStatement" ? part.body : part.properties;
  let after: Piece["node"] | null = null;
  let passedGap = false;
  for (const node of items) {
    const item = { source: theirs.source, node };
    if (code(item).startsWith(GAP)) {
      passedGap = true;
      continue;
    }
    const same = counterpart(own, source, item);
    if (same) {
      if (!fold({ source, node: same }, item, edits)) return false;
      after = same;
      continue;
    }
    if (code(item).includes(GAP) || !own.length) return false;
    const pad = indentAt(source, own[0].start);
    const put = moved(theirs.source, node, pad);
    const anchor = after ?? (passedGap ? own.at(-1)! : null);
    if (anchor) edits.push({ from: anchor.end, to: anchor.end, put: `${block ? "" : ","}\n${pad}${put}` });
    else edits.push({ from: own[0].start, to: own[0].start, put: `${put}${block ? "" : ","}\n${pad}` });
  }
  return true;
}

const isMember = (node: Piece["node"]): node is Member => node.type === "Property" || node.type === "SpreadElement";

/** The statement or entry among `own` that `item` is a new version of. */
function counterpart(own: Piece["node"][], source: string, item: Piece): Piece["node"] | undefined {
  if (isMember(item.node)) {
    const key = keyOf(item.node);
    return own.find((node) => isMember(node) && keyOf(node) === key);
  }
  const { callee, full } = signature(item.node, item.source);
  const statements = own.filter((node) => !isMember(node));
  return statements.find((node) => signature(node, source).full === full) ?? (callee ? statements.find((node) => signature(node, source).callee === callee) : undefined);
}

function foldInto(mine: Piece, theirs: Piece): string | null {
  const edits: Edit[] = [];
  if (!fold(mine, theirs, edits)) return null;
  return edits.sort((a, b) => b.from - a.from).reduce((text, { from, to, put }) => splice(text, from, to, put), mine.source);
}

/** Whether every part of a snippet is in the file already, whatever its layout. */
export function contained(existing: string, snippet: string): boolean {
  const all = squash(existing);
  const parts = chunks(snippet).map((chunk) => squash(chunk).replace(/[,;]$/, ""));
  return parts.length > 0 && parts.every((part) => all.includes(part));
}

const words = (text: string) => new Set(text.match(/[A-Za-z_$][\w$]*|"[^"]*"/g) ?? []);

/** How much two pieces of code have in common, from 0 to 1, by the words in them. */
export function alike(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  return x.intersection(y).size / Math.max(1, x.union(y).size);
}

/** Whether the file already holds calls of the same sort, such as the test(...) calls around a new test. */
export function kin(existing: string, snippet: string): boolean {
  const joined = chunks(snippet).join("\n");
  const tree = parseJs(existing);
  const calls = parseJs(joined)?.body.map((node) => signature(node, joined).callee) ?? [];
  if (!tree || !calls.length || !calls.every((call) => call && !/^console\b/.test(call))) return false;
  let found = false;
  walk(tree, (node) => {
    if (node.type === "ExpressionStatement" && calls.includes(signature(node, existing).callee)) found = true;
  });
  return found;
}

function coversWholeFile(existing: string, tree: Program, snippet: string, piece: Program): boolean {
  const theirs = new Set(piece.body.filter((node) => !isImport(node)).map((node) => signature(node, snippet).full));
  const ours = tree.body.filter((node) => !isImport(node)).map((node) => signature(node, existing).full);
  return ours.length > 0 && ours.every((full) => theirs.has(full));
}

/** Whether a snippet is a complete new version of the file. */
export function covers(existing: string, snippet: string): boolean {
  const piece = hasGap(snippet) ? null : parseJs(snippet);
  const tree = parseJs(existing);
  return !!piece && !!tree && coversWholeFile(existing, tree, snippet, piece);
}

const IMPORT = /^[ \t]*import\s(?:[^;]*?from\s*)?["']([^"']+)["'];?[ \t]*$/gm;

/** Puts each import with the others; one from the same place is swapped for the new version. */
function addImports(existing: string, imports: RegExpMatchArray[]): string {
  let text = existing;
  for (const [match, from] of imports) {
    const line = match.trim();
    if (squash(text).includes(squash(line).replace(/;$/, ""))) continue;
    const present = parseJs(text)?.body.filter((node) => node.type === "ImportDeclaration") ?? [];
    const same = present.find((node) => node.source.value === from);
    const last = present.at(-1);
    if (same) text = splice(text, same.start, same.end, line);
    else if (last) text = splice(text, last.end, last.end, `\n${line}`);
    else text = `${line}\n${text}`;
  }
  return text;
}

// On lines of its own, a fragment keeps the indent its first line had.
const asObject = (fragment: string) => `({\n${fragment}\n})`;
const asList = (fragment: string) => `[\n${fragment}\n]`;

/** The object entries a fragment is made of, as in `login: { ... },` or `async validate() { ... },`. */
function membersIn(fragment: string): Property[] | null {
  const expression = parseJs(asObject(fragment))?.body[0];
  const object = expression?.type === "ExpressionStatement" ? expression.expression : null;
  if (object?.type !== "ObjectExpression" || !object.properties.length || !object.properties.every((member) => keyOf(member) !== null)) return null;
  return object.properties.filter((member) => member.type === "Property");
}

/** The entry of the same name and kind most like this one, favouring an object the notes have just named. */
function matchingMember(text: string, tree: Program, member: Property, version: string, near: string): Property | AssignmentProperty | undefined {
  const options: { node: Property | AssignmentProperty; score: number }[] = [];
  walk(tree, (node, trail) => {
    if (node.type !== "Property" || keyOf(node) !== keyOf(member) || kindOf(node) !== kindOf(member)) return;
    const owners = trail.filter((outer) => outer.type === "Property").map(keyOf);
    const named = owners.some((owner) => owner && new RegExp(`\\b${owner.replace(/\W/g, "")}\\b`, "i").test(near));
    options.push({ node, score: alike(version, text.slice(node.start, node.end)) + (named ? 0.4 : 0) - trail.length * 0.001 });
  });
  return options.sort((a, b) => b.score - a.score)[0]?.node;
}

const commaAfter = (text: string, at: number) => /^\s*,/.exec(text.slice(at))?.[0].length ?? 0;

function appendMember(text: string, tree: Program, { source, node }: Piece): string | null {
  const objects: { node: ObjectExpression; depth: number }[] = [];
  walk(tree, (node, trail) => {
    if (node.type === "ObjectExpression" && trail.some((outer) => outer.type === "ExportNamedDeclaration")) objects.push({ node, depth: trail.length });
  });
  const last = objects.sort((a, b) => a.depth - b.depth)[0]?.node.properties.at(-1);
  if (!last) return null;
  const pad = indentAt(text, last.start);
  return splice(text, last.end, last.end + commaAfter(text, last.end), `,\n\n${pad}${moved(source, node, pad)},`);
}

function mergeMembers(existing: string, fragment: string, members: Property[], { near, addNew }: Settled): string | null {
  const source = asObject(fragment);
  let text = existing;
  for (const node of members) {
    const version = source.slice(node.start, node.end);
    const tree = parseJs(text);
    if (!tree) return null;
    const target = matchingMember(text, tree, node, version, near);
    let next: string | null = null;
    if (version.includes(GAP)) next = target ? foldInto({ source: text, node: target }, { source, node }) : null;
    else if (target) next = splice(text, target.start, target.end, moved(source, node, indentAt(text, target.start)));
    else if (addNew) next = appendMember(text, tree, { source, node });
    if (next === null) return null;
    text = next;
  }
  return text;
}

/** The objects a fragment of a list is made of, as in `{ method: "GET", path: "/about", ... },`. */
function itemsIn(fragment: string): ObjectExpression[] | null {
  const expression = parseJs(asList(fragment))?.body[0];
  const list = expression?.type === "ExpressionStatement" ? expression.expression : null;
  if (list?.type !== "ArrayExpression" || !list.elements.length) return null;
  const items = list.elements.filter((element) => element?.type === "ObjectExpression");
  return items.length === list.elements.length ? items : null;
}

/** A route's method and path, which stay when its handler changes. */
function routeOf(item: ObjectExpression, source: string): string {
  return ["method", "path"]
    .map((key) => item.properties.find((member) => keyOf(member) === key))
    .map((member) => (member?.type === "Property" ? source.slice(member.value.start, member.value.end) : ""))
    .join(" ")
    .trim();
}

function mergeItems(existing: string, fragment: string, items: ObjectExpression[]): string | null {
  const source = asList(fragment);
  let text = existing;
  for (const item of items) {
    const version = source.slice(item.start, item.end);
    const route = routeOf(item, source);
    const lists: ArrayExpression[] = [];
    const tree = parseJs(text);
    if (!tree) return null;
    walk(tree, (node) => {
      if (node.type === "ArrayExpression" && node.elements[0]?.type === "ObjectExpression") lists.push(node);
    });
    const [list] = lists.sort((a, b) => b.elements.length - a.elements.length);
    const last = list?.elements.at(-1);
    if (!last) return null;
    const same = route && list.elements.find((element) => element?.type === "ObjectExpression" && routeOf(element, text) === route);
    if (same) text = splice(text, same.start, same.end, version);
    else text = splice(text, last.end, last.end + commaAfter(text, last.end), `,\n${indentAt(text, last.start)}${version},`);
  }
  return text;
}

function statementsIn(tree: Program): TopLevel[] {
  const all: TopLevel[] = [];
  walk(tree, (node) => {
    if (node.type === "BlockStatement" || node.type === "Program") all.push(...node.body.filter((statement) => !isImport(statement)));
  });
  return all;
}

/** Swaps each statement for its new version, or puts it beside its nearest relative. */
function mergeStatements(existing: string, fragment: string, afterImports: boolean, { cursor, addNew }: Settled): Merged | null {
  const body = parseJs(fragment)?.body;
  if (!body?.length) return null;
  let text = existing;
  let anchor: number | null = null;
  let at = cursor;
  for (const node of body) {
    const version = fragment.slice(node.start, node.end);
    const { callee, full } = signature(node, fragment);
    const tree = parseJs(text);
    if (!tree) return null;
    const all = statementsIn(tree);
    const same = all.find((other) => signature(other, text).full === full && (other.type === node.type || other.type === "ExportNamedDeclaration"));
    if (version.includes(GAP)) {
      const folded = same ? foldInto({ source: text, node: same }, { source: fragment, node }) : null;
      if (folded === null) return null;
      text = folded;
      continue;
    }
    if (same) {
      anchor = same.end;
      if (squash(text.slice(same.start, same.end)) === squash(version)) continue;
      if (same.type === "ExportNamedDeclaration" && node.type !== "ExportNamedDeclaration") return null;
      const put = moved(fragment, node, indentAt(text, same.start));
      text = splice(text, same.start, same.end, put);
      anchor = same.start + put.length;
      continue;
    }
    if (!addNew) return null;
    const relative = callee ? all.filter((other) => signature(other, text).callee === callee).at(-1) : undefined;
    let spot: number | null = anchor ?? relative?.end ?? null;
    if (spot === null && (afterImports || node.type === "VariableDeclaration" || node.type === "IfStatement")) spot = tree.body.filter(isImport).at(-1)?.end ?? 0;
    if (spot === null && cursor !== null && cursor <= text.length) spot = cursor;
    if (spot === null) return null;
    const pad = indentAt(text, all.find((other) => other.end === spot)?.start ?? spot);
    const put = `\n${pad}${moved(fragment, node, pad)}`;
    text = splice(text, spot, spot, put);
    anchor = spot + put.length;
    at = anchor;
  }
  return { text, how: text === existing ? "same" : "edited", at };
}

function mergeJs(existing: string, snippet: string, options: MergeOptions = {}): Merged | null {
  const settled: Settled = { near: options.near ?? "", cursor: options.cursor ?? null, addNew: options.addNew ?? true };
  if (contained(existing, snippet)) return { text: existing, how: "same" };
  const tree = parseJs(existing);
  const whole = hasGap(snippet) ? null : parseJs(snippet);
  if (!tree) return whole && settled.addNew ? { text: snippet, how: "whole" } : null;
  if (whole && settled.addNew && coversWholeFile(existing, tree, snippet, whole)) return { text: snippet, how: "whole" };

  const marked = markGaps(snippet);
  const imports = [...marked.matchAll(IMPORT)];
  if (imports.length && !settled.addNew) return null;
  const text = addImports(existing, imports);
  const rest = marked.replace(IMPORT, "");
  if (!squash(rest)) return { text, how: text === existing ? "same" : "edited", at: settled.cursor };

  const members = membersIn(rest);
  const items = members ? null : itemsIn(rest);
  let merged: Merged | null;
  if (members) merged = edited(mergeMembers(text, rest, members, settled), settled);
  else if (items) merged = settled.addNew ? edited(mergeItems(text, rest, items), settled) : null;
  else merged = mergeStatements(text, rest, imports.length > 0, settled);
  if (!merged || !parseJs(merged.text)) return null;
  return merged.how === "same" && text !== existing ? { ...merged, how: "edited" } : merged;
}

const edited = (text: string | null, { cursor }: Settled): Merged | null => (text === null ? null : { text, how: "edited", at: cursor });

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function readJson(text: string): Json | null {
  try {
    const value: unknown = JSON.parse(text);
    return isJson(value) ? value : null;
  } catch {
    return null;
  }
}

/** A listing of package.json or its like: the whole file, or entries to swap in. */
function mergeJson(existing: string, snippet: string): Merged | null {
  const now = readJson(existing);
  if (/^\s*\{/.test(snippet)) {
    const next = readJson(snippet);
    return { text: snippet, how: now && next && JSON.stringify(now) === JSON.stringify(next) ? "same" : "whole" };
  }
  const entries = readJson(`{${snippet.trim().replace(/,$/, "")}}`);
  if (!entries || !now) return null;
  const known = new Set([...Object.keys(now), "scripts", "type", "main", "dependencies", "devDependencies"]);
  const next: Json = { ...now };
  for (const [key, value] of Object.entries(entries)) {
    if (known.has(key)) {
      next[key] = value;
      continue;
    }
    // An entry that lives one level down, like an ESLint rule, goes with its relatives.
    const family = key.split("/")[0];
    const home = Object.keys(now).find((name) => Object.keys(isJson(now[name]) ? now[name] : {}).some((other) => other.split("/")[0] === family));
    if (!home) return null;
    next[home] = { ...(next[home] as Json), [key]: value };
  }
  return { text: `${JSON.stringify(next, null, 2)}\n`, how: JSON.stringify(next) === JSON.stringify(now) ? "same" : "edited" };
}

function mergeText(existing: string, snippet: string, name: string): Merged | null {
  if (contained(existing, snippet)) return { text: existing, how: "same" };
  if (hasGap(snippet)) return null;
  if (name.endsWith("ignore")) return { text: `${existing.trimEnd()}\n${snippet}\n`, how: "edited" };
  return { text: snippet, how: "whole" };
}

export function merge(name: string, existing: string, snippet: string, options: MergeOptions = {}): Merged | null {
  if (/\.json$/i.test(name)) return mergeJson(existing, snippet);
  if (/\.[cm]?js$/i.test(name)) return mergeJs(existing, snippet, options);
  return options.addNew === false && !contained(existing, snippet) ? null : mergeText(existing, snippet, name);
}
