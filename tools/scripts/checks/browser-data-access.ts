/**
 * What browser code may still do with the anon Supabase client, now that student data goes through
 * the data API (@tutors/data-api, docs/guides/SERVER-WRITES.md): read the public tables, report errors,
 * and call the two aggregate functions or report a Live watcher. Anything else (a write, a read of a personal table, another
 * RPC) belongs behind a data API route. Realtime channels are not table access and are not checked.
 *
 * Lexical, like the other checks: it finds `.from("table")` and `.rpc("fn")` calls in browser code
 * (the Svelte packages and src/apps/<app>/src except server-only files) and reads the
 * method chained after each `.from(...)`. A server-only file that imports the anon client itself is
 * held to the same list: the anon key reaches no more on the server than in a browser, so personal
 * reads there use the service_role client (operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { REPO_ROOT } from "./lib/repo.ts";
import { SVELTE_ROOTS, inSveltePackage, isWebApp } from "../lib/layout.mjs";

/** Tables browser code may read, and what else it may do to them. */
export const BROWSER_TABLES: Readonly<Record<string, readonly string[]>> = {
  "tutors-connect-courses": ["select"],
  "tutors-connect-latest": ["select"],
  tutors_content_locks: ["select"],
  app_errors: ["insert"]
};

/** Database functions browser code may call: aggregates and public Live watcher registration. */
export const BROWSER_RPCS: readonly string[] = ["get_student_count", "get_error_counts", "realtime_watch"];

/** Server-only files: SvelteKit never bundles them for the browser. */
const SERVER_ONLY = /\.server\.ts$|(^|\/)(lib\/server\/|hooks\.server\.ts$|\+server\.ts$|\+page\.server\.ts$|\+layout\.server\.ts$)/;

/** An import of the anon client itself (`supabase` from community's supabase-client), not of its helpers or types. */
const IMPORTS_ANON_CLIENT = /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*["'][^"']*utils\/supabase-client(?:\.ts)?["']/;

export interface DataAccessFinding {
  file: string;
  line: number;
  message: string;
}

/** Findings in one browser file's source. */
export function scanBrowserSource(file: string, source: string): DataAccessFinding[] {
  const findings: DataAccessFinding[] = [];
  const lineOf = (index: number) => source.slice(0, index).split("\n").length;
  for (const m of source.matchAll(/\.from\(\s*["'`]([^"'`]+)["'`]\s*\)\s*\.\s*(\w+)\s*\(/g)) {
    const [, table, method] = m;
    const allowed = BROWSER_TABLES[table];
    if (!allowed) findings.push({ file, line: lineOf(m.index), message: `reads "${table}" from the browser; personal data goes through @tutors/data-api` });
    else if (!allowed.includes(method)) findings.push({ file, line: lineOf(m.index), message: `calls .${method}() on "${table}" from the browser; only ${allowed.join(", ")} is allowed, the rest goes through @tutors/data-api` });
  }
  for (const m of source.matchAll(/\.rpc\(\s*["'`]([^"'`]+)["'`]/g)) {
    if (!BROWSER_RPCS.includes(m[1])) findings.push({ file, line: lineOf(m.index), message: `calls the database function "${m[1]}" from the browser; only ${BROWSER_RPCS.join(", ")} are allowed` });
  }
  return findings;
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".svelte-kit" || entry === "build" || entry === "dist") continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|svelte)$/.test(entry) && !/\.(test|spec)\.ts$/.test(entry)) out.push(path);
  }
}

/** Whether a server-only file uses the anon client, and so is held to the browser's list. */
export function importsAnonClient(source: string): boolean {
  return IMPORTS_ANON_CLIENT.test(source);
}

/** Every finding in the repository's browser code, and in server code that uses the anon client. */
export function scanBrowserCode(root: string = REPO_ROOT): DataAccessFinding[] {
  const files: string[] = [];
  for (const dir of SVELTE_ROOTS) walk(join(root, dir), files);
  for (const app of readdirSync(join(root, "src/apps")).filter(isWebApp)) walk(join(root, "src/apps", app, "src"), files);
  return files
    .map((path) => relative(root, path).replaceAll("\\", "/"))
    .filter((file) => file.startsWith("src/apps/") || inSveltePackage(file))
    .map((file) => ({ file, source: readFileSync(join(root, file), "utf8") }))
    .filter(({ file, source }) => !SERVER_ONLY.test(file) || importsAnonClient(source))
    .flatMap(({ file, source }) => scanBrowserSource(file, source));
}
