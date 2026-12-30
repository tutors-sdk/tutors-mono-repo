/** The routes of the web apps, read from SvelteKit's folders: each page, and each endpoint with the methods it answers. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { byCodeUnit } from "../lib/order.mjs";
import { toPosix, walk } from "../checks/lib/repo.ts";

export interface Route {
  /** The app's folder, `reader`. */
  app: string;
  /** `/api/courses/[courseid]/locks` */
  path: string;
  /** `["GET", "PUT"]`; empty for a page. */
  methods: string[];
  /** What an endpoint's comment says first. */
  description: string;
  /** Repository-relative path. */
  file: string;
}

const METHOD = /^export\s+(?:const|(?:async\s+)?function)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/gm;
const REEXPORT = /^export\s*\{([^}]*)\}/gm;
const METHOD_NAME = /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;

/** The URL a routes folder answers: a (group) folder is not part of it. */
export function routePath(folder: string): string {
  return `/${folder
    .split("/")
    .filter((part) => part && !/^\(.*\)$/.test(part))
    .join("/")}`;
}

export function methodsOf(source: string): string[] {
  const direct = [...source.matchAll(METHOD)].map((match) => match[1]);
  const listed = [...source.matchAll(REEXPORT)].flatMap((match) => match[1].match(METHOD_NAME) ?? []);
  return [...new Set([...direct, ...listed])].sort(byCodeUnit);
}

const paragraph = (comment: string) => {
  const lines = comment.split("\n").map((line) => line.trim().replace(/^\*\s?/, ""));
  return lines
    .join("\n")
    .trim()
    .split(/\n\s*\n/, 1)[0]
    .replace(/\s+/g, " ")
    .trim();
};

/** What an endpoint says of itself: the first paragraph of the comment its file starts with, or else of its first handler's. */
export function endpointComment(source: string): string {
  const start = source.trimStart();
  if (start.startsWith("/**")) return paragraph(start.slice(3, start.indexOf("*/")));
  const handler = [...source.matchAll(METHOD)][0]?.index ?? 0;
  const before = source.slice(0, handler).trimEnd();
  return before.endsWith("*/") ? paragraph(before.slice(before.lastIndexOf("/**") + 3, -2)) : "";
}

export function readRoutes(root: string): Route[] {
  const apps = join(root, "src/apps");
  if (!existsSync(apps)) return [];
  return readdirSync(apps)
    .sort(byCodeUnit)
    .flatMap((app) => {
      const routes = join(apps, app, "src/routes");
      return walk(routes, (name) => name === "+page.svelte" || name === "+server.ts").map((file) => {
        const source = basename(file) === "+server.ts" ? readFileSync(file, "utf8") : "";
        return { app, path: routePath(toPosix(dirname(file), routes)), methods: methodsOf(source), description: endpointComment(source), file: toPosix(file, root) };
      });
    })
    .sort((a, b) => byCodeUnit(a.app, b.app) || byCodeUnit(a.path, b.path) || a.methods.length - b.methods.length);
}
