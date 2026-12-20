import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "../../../tools/scripts/checks/lib/repo.ts";
import { MIGRATIONS_DIR, splitStatements } from "../../../tools/scripts/checks/migrations.ts";


export interface Policy {
  name: string;
  table: string;
  command: string;
  roles: string[];
}

interface FunctionDef {
  name: string;
  header: string;
  securityDefiner: boolean;
}

export interface Schema {
  policies: Policy[];
  functions: Map<string, FunctionDef>;
  opaqueTables: Set<string>;
  /** Tables named in a DO block that creates no policy: it can only have removed theirs. */
  narrowedTables: Set<string>;
}

const ident = (raw: string) => raw.trim().replace(/^public\./i, "").replace(/^"|"$/g, "");

export function builtSchema(): Schema {
  const files = readdirSync(join(REPO_ROOT, MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const policies: Policy[] = [];
  const functions = new Map<string, FunctionDef>();
  const opaqueTables = new Set<string>();
  const narrowedTables = new Set<string>();

  for (const file of files) {
    const sql = readFileSync(join(REPO_ROOT, MIGRATIONS_DIR, file), "utf8");
    for (const doBlock of sql.matchAll(/\bDO\s+\$\$([\s\S]*?)\$\$/gi)) {
      const named = /\bcreate\s+policy\b/i.test(doBlock[1]) ? opaqueTables : narrowedTables;
      for (const table of doBlock[1].matchAll(/'([A-Za-z_][\w-]*)'/g)) named.add(table[1]);
    }
    for (const { text } of splitStatements(sql)) {
      let m: RegExpExecArray | null;
      if ((m = /^create policy ("[^"]+"|\S+) on (\S+)((?:[^\S\n\r\u2028\u2029].*)?)$/i.exec(text))) {
        const rest = m[3];
        const command = /\bfor (all|select|insert|update|delete)\b/i.exec(rest)?.[1].toUpperCase() ?? "ALL";
        const to = /\bto (.+?)(?: using\b| with check\b|$)/i.exec(rest)?.[1];
        policies.push({ name: ident(m[1]), table: ident(m[2]), command, roles: to ? to.split(",").map((r) => r.trim().toLowerCase()) : ["public"] });
      } else if ((m = /^drop policy (?:if exists )?("[^"]+"|\S+) on (\S+)/i.exec(text))) {
        const [name, table] = [ident(m[1]), ident(m[2])];
        const at = policies.findIndex((p) => p.name === name && p.table === table);
        if (at >= 0) policies.splice(at, 1);
      } else if ((m = /^create (?:or replace )?function (\S+?)\s*\(/i.exec(text))) {
        const name = ident(m[1]);
        functions.set(name, { name, header: text, securityDefiner: /\bsecurity definer\b/i.test(text) });
      }
    }
  }
  return { policies, functions, opaqueTables, narrowedTables };
}

export function anonPolicies(schema: Schema, table: string, command: "SELECT" | "INSERT" | "UPDATE" | "DELETE"): Policy[] {
  if (schema.opaqueTables.has(table)) throw new Error(`a DO block in operate/supabase/migrations names ${table}; its policies cannot be read from the SQL text`);
  const found = schema.policies.filter((p) => p.table === table && (p.command === command || p.command === "ALL") && p.roles.some((r) => r === "anon" || r === "public"));
  // A DO block that creates no policy can only have dropped some: "none" stays true, a policy found may be gone.
  if (found.length > 0 && schema.narrowedTables.has(table)) throw new Error(`a DO block in operate/supabase/migrations may drop the policies on ${table}; they cannot be read from the SQL text`);
  return found;
}

export function anyAnonPolicy(schema: Schema, table: string): Policy[] {
  return (["SELECT", "INSERT", "UPDATE", "DELETE"] as const).flatMap((c) => anonPolicies(schema, table, c));
}
