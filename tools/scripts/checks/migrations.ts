/**
 * Expand/contract check for operate/supabase/migrations, the directory the release
 * harness reads (docs/guides/MIGRATIONS.md).
 *
 *   pnpm check:migrations                  # migrations added since the merge base with origin/main (or main)
 *   pnpm check:migrations --base <ref>     # ... since another ref
 *   pnpm check:migrations --all            # treat every migration as new
 *
 * The harness (tutors-sdk/tutors-release-harness, `--mode migration`) applies
 * the deployed version's migrations to a throwaway Postgres, then the ones the
 * candidate adds, and fails on anything version a still reads that is gone or
 * narrower: a dropped or renamed table or column, a changed column type, a new
 * NOT NULL without a default, a removed index, function or policy. That is
 * decided on the real catalogue, which needs Docker and a database. This check
 * reads the SQL instead, so the author hears about it on the PR, and it reads
 * the shape rules the harness cannot see: file names, order, and a merged
 * migration being edited (the harness only applies files a does not have, so an
 * edit to a merged file is invisible to it).
 *
 * A destructive statement is allowed when release/claims.yaml carries a claim
 * `artefact: migration` whose scope matches what it removes: the same claim the
 * harness needs. The scope is what the harness reports: `table`, `table.column`,
 * an index name, `table:policy`, or `function/<argument count>`.
 *
 * A contract step never ships in the release that makes it safe. A migration with
 * a destructive statement (or a DO block that drops or revokes, or a REVOKE from
 * anon or authenticated) must say which release it contracts for, in a header
 * line `-- contract-for: vX.Y.Z`, and that version must already be released: a
 * `### vX.Y.Z` heading in CHANGELOG.md. The code that stops using what the
 * migration removes ships in release N; the migration can only name N once N is
 * out, so it lands in N+1 at the earliest (docs/guides/MIGRATIONS.md). A statement that narrows only
 * objects the same file created above it is neither destructive nor a contract step: nothing released
 * can use them. Anything the check cannot prove was created in the file stays a contract step.
 *
 * The scan is lexical, not a SQL parser. It knows comments, quoted strings and
 * dollar-quoted bodies, and reads the statements whose effect it can name. What
 * it cannot name (the statements inside a DO block, a type change hidden in a
 * function) is the harness's to catch; a DO block that drops or revokes still
 * counts as a contract step here.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import yaml from "js-yaml";
import { REPO_ROOT } from "./lib/repo.ts";
import { pathIn } from "../lib/layout.mjs";
import { byCodeUnit } from "../lib/order.mjs";

export const MIGRATIONS_DIR = "operate/supabase/migrations";

/** `<version>_<snake_case_name>.sql`: a date or timestamp, then what it does. Sorted by name, the way the harness and the Supabase CLI order them. */
export const MIGRATION_NAME = /^\d{8,14}_[a-z0-9][a-z0-9_]*\.sql$/;

export type Kind =
  | "drop-table"
  | "drop-column"
  | "rename-table"
  | "rename-column"
  | "change-type"
  | "set-not-null"
  | "add-not-null-column"
  | "drop-index"
  | "drop-policy"
  | "drop-function"
  | "drop-schema"
  | "truncate"
  | "drop-other"
  | "opaque-contract"
  | "revoke";

export interface Finding {
  file: string;
  line: number;
  kind: Kind;
  /** What the harness would call the hunk: `table`, `table.column`, index name, `table:policy`, `function/<n>`. */
  scope: string;
  /**
   * `error` fails the check unless a claim covers it; `warn` is reported only; `contract` needs no claim
   * (the harness sees its real effect) but makes the file a contract step, bound by the contract-for rule.
   */
  severity: "error" | "warn" | "contract";
  message: string;
}

export interface Claim {
  artefact: string;
  scope: string;
}

export interface Statement {
  text: string;
  line: number;
  /** Where the statement starts in the source, so a DO block's body can be placed among the statements. */
  offset: number;
}

// ---- tokenising ------------------------------------------------------------------------------

/**
 * Split SQL into statements with comments removed and the insides of string
 * literals and dollar-quoted bodies blanked, so a `;` or a `DROP` inside one is
 * not read as SQL. Quoted identifiers are kept.
 */
export function splitStatements(sql: string): Statement[] {
  const out: Statement[] = [];
  let current = "";
  let startLine = 1;
  let startOffset = 0;
  let line = 1;
  let i = 0;
  const flush = () => {
    const text = current.replace(/\s+/g, " ").trim();
    if (text) out.push({ text, line: startLine, offset: startOffset });
    current = "";
  };
  const push = (chunk: string) => {
    if (!current.trim() && chunk.trim()) {
      startLine = line;
      startOffset = i;
    }
    current += chunk;
  };
  while (i < sql.length) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    if (two === "--") {
      while (i < sql.length && sql[i] !== "\n") i++;
    } else if (two === "/*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      line += (sql.slice(i, stop).match(/\n/g) ?? []).length;
      i = stop;
      push(" ");
    } else if (ch === "'") {
      let j = i + 1;
      while (j < sql.length && !(sql[j] === "'" && sql[j + 1] !== "'")) j += sql[j] === "'" ? 2 : 1;
      line += (sql.slice(i, j + 1).match(/\n/g) ?? []).length;
      push("''");
      i = j + 1;
    } else if (ch === '"') {
      let j = i + 1;
      while (j < sql.length && sql[j] !== '"') j++;
      push(sql.slice(i, j + 1));
      i = j + 1;
    } else if (ch === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      const end = tag ? sql.indexOf(tag[0], i + tag[0].length) : -1;
      if (tag && end !== -1) {
        const stop = end + tag[0].length;
        line += (sql.slice(i, stop).match(/\n/g) ?? []).length;
        push("$$ $$");
        i = stop;
      } else {
        push(ch);
        i++;
      }
    } else if (ch === ";") {
      flush();
      i++;
    } else {
      if (ch === "\n") line++;
      push(ch);
      i++;
    }
  }
  flush();
  return out;
}

const IDENT = String.raw`(?:"[^"]+"|[a-z_][a-z0-9_$]*)`;
const QUALIFIED = String.raw`(?:${IDENT}\.)?${IDENT}`;

/** `public."Foo"` -> `Foo`; unquoted names fold to lower case, as Postgres does. */
function name(raw: string): string {
  const last = raw.trim().replace(/^.*\.(?=(?:"[^"]+"|[^."]+)$)/, "");
  return last.startsWith('"') ? last.slice(1, -1) : last.toLowerCase();
}

/** Split on commas that are not inside parentheses. */
function topLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function argCount(args: string): number {
  const inner = args.trim().replace(/^\(/, "").replace(/\)$/, "").trim();
  return inner ? topLevelCommas(inner).length : 0;
}

// ---- objects a migration names ---------------------------------------------------------------

/**
 * A schema object a statement names. Tables, views, sequences and indexes share one namespace in
 * Postgres, so they are all a `relation`. `schema` is null when the name is unqualified. `args` is a
 * function's signature, one entry per argument holding the spellings its type may be read as;
 * undefined when the statement names the function without one.
 */
export interface ObjectRef {
  kind: "relation" | "function" | "type";
  schema: string | null;
  name: string;
  args?: string[][];
}

/** An object a statement in the file creates; `guarded` when `IF NOT EXISTS` or `OR REPLACE` lets it already exist. */
interface Created extends ObjectRef {
  offset: number;
  guarded: boolean;
}

const unquote = (id: string) => (id.startsWith('"') ? id.slice(1, -1) : id.toLowerCase());

function parseRef(raw: string, kind: ObjectRef["kind"]): ObjectRef | null {
  const m = new RegExp(String.raw`^(?:(${IDENT})\.)?(${IDENT})$`, "i").exec(raw.trim());
  return m ? { kind, schema: m[1] ? unquote(m[1]) : null, name: unquote(m[2]) } : null;
}

const TYPE_ALIASES: Record<string, string> = {
  int: "integer",
  int4: "integer",
  int8: "bigint",
  int2: "smallint",
  bool: "boolean",
  varchar: "character varying",
  char: "character",
  float8: "double precision",
  float4: "real",
  decimal: "numeric",
  timestamptz: "timestamp with time zone",
  timetz: "time with time zone"
};

/** `int [ ][]  ` as `int[]`: trailing array brackets, with blanks inside or before them, become one `[]`. */
function collapseArraySuffix(type: string): string {
  let rest = type.trimEnd();
  let brackets = 0;
  while (rest.endsWith("]")) {
    const open = rest.lastIndexOf("[");
    if (open < 0 || rest.slice(open + 1, -1).trim() !== "") break;
    rest = rest.slice(0, open);
    brackets++;
  }
  return brackets ? `${rest.trimEnd()}[]` : type;
}

function normaliseType(type: string): string {
  const t = collapseArraySuffix(type.replace(/\([^)]*\)/g, "")).replace(/^pg_catalog\./, "").trim();
  const array = t.endsWith("[]") ? "[]" : "";
  const base = array ? t.slice(0, -2).trim() : t;
  return (TYPE_ALIASES[base] ?? base) + array;
}

/**
 * A function's argument list as the types Postgres resolves it by: OUT arguments are not part of the
 * signature, a mode and a default are dropped, and an argument with a name may be read either way
 * (`p_id text` is `text`, but `double precision` is one type), so each keeps both spellings.
 */
function signature(list: string): string[][] {
  const args: string[][] = [];
  for (const raw of topLevelCommas(list)) {
    let arg = raw.toLowerCase().replace(/\s+/g, " ").trim();
    const mode = /^(in|out|inout|variadic) /.exec(arg);
    if (mode?.[1] === "out") continue;
    if (mode) arg = arg.slice(mode[0].length);
    const defaultAt = /\bdefault\b|=/.exec(arg)?.index;
    if (defaultAt !== undefined) arg = arg.slice(0, defaultAt).trim();
    const spellings = [arg];
    const space = arg.indexOf(" ");
    if (space > 0) spellings.push(arg.slice(space + 1));
    args.push(spellings.map(normaliseType));
  }
  return args;
}

/** The text inside the parenthesis that opens at `open`, or null when it never closes. */
function parenGroup(text: string, open: number): string | null {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return text.slice(open + 1, i);
  }
  return null;
}

/** `f`, `public.f(text)`: a function as REVOKE ... ON FUNCTION and DROP FUNCTION name it. */
function parseFunction(raw: string): ObjectRef | null {
  const m = new RegExp(String.raw`^(${QUALIFIED})\s*(?:\((.*)\))?$`, "i").exec(raw.trim());
  const ref = m && parseRef(m[1], "function");
  if (!ref) return null;
  return m[2] === undefined ? ref : { ...ref, args: signature(m[2]) };
}

/** What a statement creates. Anything it does not recognise creates nothing, so nothing is exempted by it. */
export function createdBy(text: string): Omit<Created, "offset">[] {
  let m: RegExpExecArray | null;
  if ((m = new RegExp(String.raw`^create (or replace )?(?:(?:global |local )?(?:temp|temporary) |unlogged )?(?:recursive )?(?:materialized )?(?:table|view|sequence) (if not exists )?(${QUALIFIED})`, "i").exec(text))) {
    const ref = parseRef(m[3], "relation");
    return ref ? [{ ...ref, guarded: !!(m[1] || m[2]) }] : [];
  }
  if ((m = new RegExp(String.raw`^create (?:unique )?index (?:concurrently )?(if not exists )?(${IDENT}) on (?:only )?(${QUALIFIED})`, "i").exec(text))) {
    // An index lives in its table's schema.
    const table = parseRef(m[3], "relation");
    return table ? [{ kind: "relation", schema: table.schema, name: unquote(m[2]), guarded: !!m[1] }] : [];
  }
  if ((m = new RegExp(String.raw`^create (or replace )?(?:function|procedure) (${QUALIFIED})\s*\(`, "i").exec(text))) {
    const ref = parseRef(m[2], "function");
    const args = parenGroup(text, m[0].length - 1);
    return ref && args !== null ? [{ ...ref, args: signature(args), guarded: !!m[1] }] : [];
  }
  if ((m = new RegExp(String.raw`^create (?:type|domain) (${QUALIFIED})`, "i").exec(text))) {
    const ref = parseRef(m[1], "type");
    return ref ? [{ ...ref, guarded: false }] : [];
  }
  return [];
}

/**
 * The objects a REVOKE narrows, or null when it names something this check cannot place: a schema,
 * `ALL TABLES IN SCHEMA`, a role membership, a name built at run time.
 */
export function revokeTargets(text: string): ObjectRef[] | null {
  const m = /^revoke (?:grant option for )?(.+?) on (.+?) from (.+)$/i.exec(text.replace(/\s+/g, " ").trim());
  if (!m) return null;
  let objects = m[2];
  let kind: ObjectRef["kind"] = "relation";
  const keyword = /^(table|sequence|function|procedure|routine|type|domain|schema|database|language|tablespace|foreign|large|all|parameter) /i.exec(objects);
  if (keyword) {
    const word = keyword[1].toLowerCase();
    if (["table", "sequence"].includes(word)) kind = "relation";
    else if (["function", "procedure", "routine"].includes(word)) kind = "function";
    else if (["type", "domain"].includes(word)) kind = "type";
    else return null;
    objects = objects.slice(keyword[0].length);
  }
  const targets = topLevelCommas(objects).map((o) => (kind === "function" ? parseFunction(o) : parseRef(o, kind)));
  return targets.length > 0 && targets.every((t) => t !== null) ? (targets as ObjectRef[]) : null;
}

function sameSignature(created: string[][], named: string[][]): boolean {
  return created.length === named.length && created.every((spellings, i) => spellings.some((s) => named[i].includes(s)));
}

/**
 * Whether a statement at `offset` narrows only what the file created before it. A name another
 * migration or SQL script also uses may already exist, so an `IF NOT EXISTS` or `OR REPLACE` of it
 * proves nothing; a plain CREATE fails when the object exists, so it proves the object is new.
 */
function ownedBy(created: Created[], elsewhere: string[], searchPathSet: boolean) {
  const known = (n: string) => {
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const word = new RegExp(`(^|[^a-z0-9_$])${escaped}($|[^a-z0-9_$])`, "i");
    return elsewhere.some((text) => word.test(text));
  };
  const schemaOf = (ref: ObjectRef) => ref.schema ?? (searchPathSet ? null : "public");
  return (targets: (ObjectRef | undefined)[] | null, offset: number): boolean =>
    !!targets &&
    targets.length > 0 &&
    targets.every(
      (t) =>
        !!t &&
        created.some(
          (c) =>
            c.offset < offset &&
            c.kind === t.kind &&
            c.name === t.name &&
            (schemaOf(c) === null || schemaOf(t) === null ? c.schema === t.schema : schemaOf(c) === schemaOf(t)) &&
            (!t.args || sameSignature(c.args ?? [], t.args)) &&
            (!c.guarded || !known(c.name))
        )
    );
}

// ---- reading statements ----------------------------------------------------------------------

type Draft = Omit<Finding, "file" | "line"> & { target?: ObjectRef };

function alterTableActions(text: string): Draft[] {
  const head = new RegExp(String.raw`^alter table (?:if exists )?(?:only )?(${QUALIFIED})\s+(.*)$`, "i").exec(text);
  if (!head) return [];
  const table = name(head[1]);
  const target = parseRef(head[1], "relation") ?? undefined;
  const drafts: Draft[] = [];
  for (const action of topLevelCommas(head[2])) {
    let m: RegExpExecArray | null;
    if ((m = new RegExp(String.raw`^drop (?:column )?(?:if exists )?(${IDENT})(?:\s|$)`, "i").exec(action)) && !/^drop (constraint|not null|default|identity|expression)\b/i.test(action)) {
      const column = name(m[1]);
      drafts.push({ kind: "drop-column", scope: `${table}.${column}`, severity: "error", message: `drops column ${table}.${column}` });
    } else if ((m = new RegExp(String.raw`^rename (?:column )?(${IDENT}) to (${IDENT})`, "i").exec(action)) && !/^rename constraint\b/i.test(action)) {
      const column = name(m[1]);
      drafts.push({ kind: "rename-column", scope: `${table}.${column}`, severity: "error", message: `renames column ${table}.${column} to ${name(m[2])}` });
    } else if ((m = new RegExp(String.raw`^rename to (${IDENT})`, "i").exec(action))) {
      drafts.push({ kind: "rename-table", scope: table, severity: "error", message: `renames table ${table} to ${name(m[1])}` });
    } else if ((m = new RegExp(String.raw`^alter (?:column )?(${IDENT}) (?:set data )?type\b`, "i").exec(action))) {
      const column = name(m[1]);
      drafts.push({ kind: "change-type", scope: `${table}.${column}`, severity: "error", message: `changes the type of ${table}.${column}` });
    } else if ((m = new RegExp(String.raw`^alter (?:column )?(${IDENT}) set not null\b`, "i").exec(action))) {
      const column = name(m[1]);
      drafts.push({ kind: "set-not-null", scope: `${table}.${column}`, severity: "error", message: `makes ${table}.${column} NOT NULL; version a's inserts fail unless the column has a default` });
    } else if ((m = new RegExp(String.raw`^add (?:column )?(?:if not exists )?(${IDENT}) (.*)$`, "i").exec(action)) && !/^add (constraint|primary|foreign|unique|check|exclude)\b/i.test(action)) {
      const rest = m[2];
      if (/\bnot null\b/i.test(rest) && !/\bdefault\b/i.test(rest) && !/\b(serial|bigserial|smallserial|generated)\b/i.test(rest)) {
        const column = name(m[1]);
        drafts.push({ kind: "add-not-null-column", scope: `${table}.${column}`, severity: "error", message: `adds ${table}.${column} NOT NULL with no default; version a's inserts fail` });
      }
    }
  }
  return drafts.map((d) => ({ ...d, target }));
}

/** The findings of one statement, without file and line. */
export function readStatement(text: string): Draft[] {
  let m: RegExpExecArray | null;
  if (/^alter table\b/i.test(text)) return alterTableActions(text);
  if ((m = /^drop table (?:if exists )?(.*?)(?: cascade| restrict)?$/i.exec(text))) {
    return topLevelCommas(m[1]).map((t) => ({ kind: "drop-table" as const, scope: name(t), severity: "error" as const, message: `drops table ${name(t)}`, target: parseRef(t, "relation") ?? undefined }));
  }
  if ((m = new RegExp(String.raw`^drop index (?:concurrently )?(?:if exists )?(.*?)(?: cascade| restrict)?$`, "i").exec(text))) {
    return topLevelCommas(m[1]).map((i) => ({ kind: "drop-index" as const, scope: name(i), severity: "error" as const, message: `drops index ${name(i)}`, target: parseRef(i, "relation") ?? undefined }));
  }
  if ((m = new RegExp(String.raw`^drop policy (?:if exists )?(${IDENT}) on (${QUALIFIED})`, "i").exec(text))) {
    // A policy belongs to its table: one on a table the file created is as new as the table.
    return [{ kind: "drop-policy", scope: `${name(m[2])}:${name(m[1])}`, severity: "error", message: `drops policy ${name(m[1])} on ${name(m[2])}`, target: parseRef(m[2], "relation") ?? undefined }];
  }
  if ((m = new RegExp(String.raw`^drop function (?:if exists )?(${QUALIFIED})\s*(\(.*\))?`, "i").exec(text))) {
    const n = argCount(m[2] ?? "()");
    return [{ kind: "drop-function", scope: `${name(m[1])}/${n}`, severity: "error", message: `drops function ${name(m[1])} taking ${n} argument${n === 1 ? "" : "s"}`, target: parseFunction(m[1] + (m[2] ?? "")) ?? undefined }];
  }
  if ((m = new RegExp(String.raw`^drop schema (?:if exists )?(${IDENT})`, "i").exec(text))) {
    return [{ kind: "drop-schema", scope: name(m[1]), severity: "error", message: `drops schema ${name(m[1])}` }];
  }
  if ((m = new RegExp(String.raw`^truncate (?:table )?(?:only )?(${QUALIFIED})`, "i").exec(text))) {
    return [{ kind: "truncate", scope: name(m[1]), severity: "error", message: `truncates ${name(m[1])}: version a's reads lose their rows`, target: parseRef(m[1], "relation") ?? undefined }];
  }
  if ((m = new RegExp(String.raw`^drop (view|materialized view|type|trigger|extension|sequence|rule|domain) (?:if exists )?(${QUALIFIED})`, "i").exec(text))) {
    const what = m[1].toLowerCase();
    const kind = /view|sequence/.test(what) ? "relation" : /type|domain/.test(what) ? "type" : null;
    const target = kind ? (parseRef(m[2], kind) ?? undefined) : undefined;
    return [{ kind: "drop-other", scope: name(m[2]), severity: "warn", message: `drops ${what} ${name(m[2])} (the harness does not compare it; check version a does not use it)`, target }];
  }
  return [];
}

/** A DO block's body is blanked by splitStatements; one that drops, revokes or truncates is a contract step whatever it names. */
const OPAQUE_CONTRACT = /\b(?:drop\s+(?:policy|table|column|function|index|schema|view)|revoke|truncate)\b/gi;

type Owned = ReturnType<typeof ownedBy>;

/**
 * The objects one drop, revoke or truncate in a DO block narrows, read from its keyword to the end of
 * the string literal or statement it sits in (`EXECUTE format('REVOKE ALL ON public.t FROM %I', r)`
 * names public.t). Null when any of them is built at run time or not read.
 */
function opaqueTargets(body: string, at: number): (ObjectRef | undefined)[] | null {
  const text = body.slice(at).split(/[;']/)[0].replace(/\s+/g, " ").trim();
  if (/^revoke\b/i.test(text)) return revokeTargets(text);
  const drafts = readStatement(text);
  return drafts.length > 0 ? drafts.map((d) => d.target) : null;
}

function opaqueContracts(file: string, sql: string, owned: Owned): Finding[] {
  const findings: Finding[] = [];
  for (const m of sql.matchAll(/\bdo\s+(\$[A-Za-z_]*\$)([\s\S]*?)\1/gi)) {
    const body = m[2].replace(/--[^\n]*/g, "");
    const narrowing = [...body.matchAll(OPAQUE_CONTRACT)];
    if (narrowing.length === 0) continue;
    // Every drop and revoke in it names an object the file created above it: nothing released can use those.
    if (narrowing.every((n) => owned(opaqueTargets(body, n.index), m.index))) continue;
    const line = sql.slice(0, m.index).split("\n").length;
    findings.push({ kind: "opaque-contract", scope: "do-block", severity: "contract", message: "runs a DO block that drops, revokes or truncates", file, line });
  }
  return findings;
}

/**
 * Destructive statements in one migration file. A statement that narrows only what the file itself
 * created earlier (a REVOKE on its new table, a DROP POLICY on it, a REVOKE EXECUTE on its new
 * function) is not destructive: no released version can use an object that did not exist. `elsewhere`
 * is the SQL that runs before this file (earlier migrations, hand-run scripts, the legacy tables);
 * an object created with IF NOT EXISTS or OR REPLACE whose name appears there may already exist,
 * so narrowing it still counts.
 */
export function scanMigration(file: string, sql: string, elsewhere: string[] = []): Finding[] {
  const statements = splitStatements(sql);
  const searchPathSet = statements.some((s) => /^set (?:session |local )?search_path\b/i.test(s.text));
  const created: Created[] = statements.flatMap((s) => createdBy(s.text).map((c) => ({ ...c, offset: s.offset })));
  const owned = ownedBy(created, elsewhere, searchPathSet);
  const findings = statements.flatMap((s) => {
    const drafts = readStatement(s.text).filter((d) => !owned([d.target], s.offset));
    const revoke = /^revoke\b.*\bfrom\s+(\S.*|)$/i.exec(s.text);
    if (revoke && /\b(anon|authenticated)\b/i.test(revoke[1]) && !owned(revokeTargets(s.text), s.offset)) {
      drafts.push({ kind: "revoke", scope: "grant", severity: "contract", message: "revokes a privilege from anon or authenticated" });
    }
    return drafts.map((d): Finding => ({ kind: d.kind, scope: d.scope, severity: d.severity, message: d.message, file, line: s.line }));
  });
  return [...findings, ...opaqueContracts(file, sql, owned)].sort((a, b) => a.line - b.line);
}

// ---- contract steps --------------------------------------------------------------------------

/** The release a contract migration names in its `-- contract-for: vX.Y.Z` header, or null. */
export function contractFor(sql: string): string | null {
  return /^--\s*contract-for:\s*v?(\d+\.\d+\.\d+)\s*$/im.exec(sql)?.[1] ?? null;
}

/** Every version CHANGELOG.md records as released: its `### vX.Y.Z` headings, in any app's section. */
export function releasedVersions(changelog: string): Set<string> {
  return new Set([...changelog.matchAll(/^###\s+v(\d+\.\d+\.\d+)\b/gm)].map((m) => m[1]));
}

// ---- claims ----------------------------------------------------------------------------------

function globToRegExp(glob: string): RegExp {
  const source = glob
    .split("**")
    .map((part) => part.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${source}$`, "i");
}

export function claimCovers(claim: Claim, finding: Finding): boolean {
  return (claim.artefact === "migration" || claim.artefact === "*") && globToRegExp(claim.scope.trim()).test(finding.scope);
}

/** Claims from a release/claims.yaml text; an unparseable file contributes none (release-claims reports it). */
export function readClaims(text: string): Claim[] {
  try {
    const doc = yaml.load(text) as { claims?: unknown } | null;
    if (!doc || !Array.isArray(doc.claims)) return [];
    return doc.claims.filter((c): c is Claim => !!c && typeof (c as Claim).artefact === "string" && typeof (c as Claim).scope === "string");
  } catch {
    return [];
  }
}

// ---- file rules ------------------------------------------------------------------------------

export interface Change {
  status: "A" | "M" | "D";
  file: string;
}

/**
 * Rules about the directory rather than the SQL. `existing` is the file names
 * at the base (the deployed side); `all` is every file now. Both are bare names.
 */
export function layoutFindings(all: string[], existing: string[] = [], changes: Change[] = []): string[] {
  const errors: string[] = [];
  const sql = all.filter((f) => f.endsWith(".sql"));
  for (const file of sql) {
    if (!MIGRATION_NAME.test(file)) errors.push(`${file}: name must be <yyyymmdd[hhmmss]>_<snake_case>.sql (lower case, no spaces)`);
  }
  const seen = new Map<string, string>();
  for (const file of sql) {
    const version = file.split("_")[0];
    const other = seen.get(version);
    if (other) errors.push(`${file}: shares its version prefix ${version} with ${other}; two migrations from one day need distinct timestamps`);
    else seen.set(version, file);
  }
  const newest = [...existing].filter((f) => f.endsWith(".sql")).sort(byCodeUnit).pop();
  for (const change of changes) {
    const file = change.file;
    if (change.status === "M") errors.push(`${file}: a merged migration is never edited. The harness applies only files the deployed version lacks, so the edit would not be rehearsed. Add a new migration instead`);
    else if (change.status === "D") errors.push(`${file}: a merged migration is never deleted or renamed; deployed databases have already run it. Add a new migration instead`);
    else if (newest && file.endsWith(".sql") && file <= newest) errors.push(`${file}: sorts before ${newest}, which is already merged. A new migration must sort after every existing one`);
  }
  return errors;
}

export interface Report {
  errors: string[];
  claimed: string[];
  warnings: string[];
}

/**
 * The SQL that runs before `file`, for scanMigration: the migrations that sort before it, and every
 * other tracked SQL file (hand-run scripts, the legacy tables production had before this directory)
 * except test fixtures. A name found there may already exist when `file` runs.
 */
export function sqlBefore(file: string, migrations: string[] = existsSync(join(REPO_ROOT, MIGRATIONS_DIR)) ? readdirSync(join(REPO_ROOT, MIGRATIONS_DIR)) : []): string[] {
  const earlier = migrations.filter((f) => f.endsWith(".sql") && f < file).map((f) => readFileSync(join(REPO_ROOT, MIGRATIONS_DIR, f), "utf8"));
  return [...earlier, ...otherSql()];
}

let otherSqlCache: string[] | undefined;
function otherSql(): string[] {
  otherSqlCache ??= git(["ls-files", "-z", "--", "*.sql"])
    .split("\0")
    .filter((p) => p && !p.startsWith(`${MIGRATIONS_DIR}/`) && !p.startsWith("tests/conformance/fixtures/") && existsSync(join(REPO_ROOT, p)))
    .map((p) => readFileSync(join(REPO_ROOT, p), "utf8"));
  return otherSqlCache;
}

/**
 * Everything the check says about the added migrations, given the claims and the versions CHANGELOG.md
 * records as released (for the contract-for rule).
 */
export function evaluate(
  added: { file: string; sql: string }[],
  claims: Claim[],
  released: Set<string> = new Set(),
  elsewhere: (file: string) => string[] = () => []
): Pick<Report, "errors" | "claimed" | "warnings"> {
  const report = { errors: [] as string[], claimed: [] as string[], warnings: [] as string[] };
  for (const { file, sql } of added) {
    const findings = scanMigration(file, sql, elsewhere(file));
    if (findings.some((f) => f.severity === "error" || f.severity === "contract")) {
      const version = contractFor(sql);
      if (!version) {
        report.errors.push(
          `${file}: is a contract step (it removes or narrows something) but names no released version. Add a header line "-- contract-for: vX.Y.Z" naming the release whose code no longer needs what it removes; that release must be out before this migration lands (docs/guides/MIGRATIONS.md)`
        );
      } else if (!released.has(version)) {
        report.errors.push(
          `${file}: contracts for v${version}, which CHANGELOG.md does not record as released. A contract step cannot land in the same release as its expand: move it to a release after v${version} ships (docs/guides/MIGRATIONS.md)`
        );
      }
    }
    for (const f of findings) {
      const where = `${file}:${f.line}: ${f.message} [${f.scope}]`;
      if (f.severity === "warn") report.warnings.push(where);
      else if (f.severity === "contract") report.claimed.push(`${where} (contract step; the harness judges its effect)`);
      else if (claims.some((c) => claimCovers(c, f))) report.claimed.push(where);
      else
        report.errors.push(
          `${where}\n    Destructive while version a runs. Expand now, contract in a later release (docs/guides/MIGRATIONS.md), or claim it in release/claims.yaml: artefact: migration, scope: "${f.scope}"`
        );
    }
  }
  return report;
}

// ---- git and CLI -----------------------------------------------------------------------------

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); // NOSONAR typescript:S4036 repo tooling runs the developer's or CI runner's own git
}

function resolveBase(explicit?: string): string | undefined {
  for (const ref of explicit ? [explicit] : ["origin/main", "main"]) {
    try {
      return git(["merge-base", ref, "HEAD"]).trim();
    } catch {
      /* try the next */
    }
  }
  return undefined;
}

/** Where the migrations were at `base`: supabase/migrations before the move to operate/, MIGRATIONS_DIR after it. */
function migrationsDirAt(base: string): string {
  return git(["ls-tree", "--name-only", base, "--", MIGRATIONS_DIR]).trim() ? MIGRATIONS_DIR : pathIn("packages", MIGRATIONS_DIR);
}

/** The migration files `base` had: name -> blob. */
function filesAt(base: string, dir: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const row of git(["ls-tree", base, `${dir}/`]).split("\n").filter(Boolean)) {
    const [info, path] = row.split("\t");
    files.set(path.replace(`${dir}/`, ""), info.split(" ")[2]);
  }
  return files;
}

function changesSince(base: string): Change[] {
  const changes: Change[] = [];
  const atBase = migrationsDirAt(base);
  if (atBase !== MIGRATIONS_DIR) {
    // The base is from before the move: compare the files by name and content rather than by path.
    const before = filesAt(base, atBase);
    const dir = join(REPO_ROOT, MIGRATIONS_DIR);
    const now = existsSync(dir) ? readdirSync(dir) : [];
    for (const file of now) {
      const blob = git(["hash-object", "--path", `${MIGRATIONS_DIR}/${file}`, join(dir, file)]).trim();
      if (!before.has(file)) changes.push({ status: "A", file });
      else if (before.get(file) !== blob) changes.push({ status: "M", file });
    }
    for (const file of before.keys()) if (!now.includes(file)) changes.push({ status: "D", file });
    return changes;
  }
  const diff = git(["diff", "--name-status", "--no-renames", base, "--", MIGRATIONS_DIR]);
  for (const row of diff.split("\n").filter(Boolean)) {
    const [status, path] = row.split("\t");
    changes.push({ status: status === "A" || status === "D" ? status : "M", file: path.replace(`${MIGRATIONS_DIR}/`, "") });
  }
  for (const path of git(["ls-files", "--others", "--exclude-standard", "--", MIGRATIONS_DIR]).split("\n").filter(Boolean)) {
    changes.push({ status: "A", file: path.replace(`${MIGRATIONS_DIR}/`, "") });
  }
  return changes;
}

function main(): void {
  const args = process.argv.slice(2);
  const all = args.includes("--all");
  const baseArg = args.includes("--base") ? args[args.indexOf("--base") + 1] : undefined;
  const dir = join(REPO_ROOT, MIGRATIONS_DIR);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];

  const base = all ? undefined : resolveBase(baseArg);
  let existing: string[] = [];
  let changes: Change[];
  if (base) {
    const atBase = migrationsDirAt(base);
    existing = git(["ls-tree", "--name-only", base, `${atBase}/`]).split("\n").filter(Boolean).map((p) => p.replace(`${atBase}/`, ""));
    changes = changesSince(base);
  } else {
    process.stdout.write(`No base to compare with${all ? " (--all)" : ""}: every migration is treated as new.` + "\n");
    changes = files.map((file) => ({ status: "A" as const, file }));
  }

  const claimsFile = join(REPO_ROOT, "release/claims.yaml");
  const claims = existsSync(claimsFile) ? readClaims(readFileSync(claimsFile, "utf8")) : [];
  const added = changes.filter((c) => c.status === "A" && c.file.endsWith(".sql") && files.includes(c.file)).map((c) => ({ file: c.file, sql: readFileSync(join(dir, c.file), "utf8") }));

  const changelogFile = join(REPO_ROOT, "CHANGELOG.md");
  const released = existsSync(changelogFile) ? releasedVersions(readFileSync(changelogFile, "utf8")) : new Set<string>();
  const errors = layoutFindings(files, existing, all || !base ? [] : changes);
  const report = evaluate(added, claims, released, (file) => sqlBefore(file, files));
  errors.push(...report.errors);

  for (const line of report.warnings) process.stdout.write(`WARN: ${line}` + "\n");
  for (const line of report.claimed) process.stdout.write(`CLAIMED: ${line}` + "\n");
  if (errors.length > 0) {
    process.stderr.write(`FAIL: ${MIGRATIONS_DIR} breaks the migration rules the release harness enforces:` + "\n");
    for (const e of errors) process.stderr.write(`  ${e}` + "\n");
    process.exit(1);
  }
  process.stdout.write(`OK: ${added.length} added migration${added.length === 1 ? "" : "s"} checked (${files.length} in ${MIGRATIONS_DIR}${base ? `, base ${base.slice(0, 8)}` : ""}).` + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
