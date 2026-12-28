import { posix } from "node:path";
import { contained, covers, hasGap, kin, merge, type Merged } from "./merge.ts";
import { family, type EditTodo } from "./plan.ts";
import { locate, type Place, type Project } from "./project.ts";
import type { Files } from "./read.ts";

const { basename, dirname, join } = posix;

export interface Spot extends Place {
  /** The name as the notes give it. */
  said: string;
}

export interface Placed extends Merged {
  path: string;
  /** Files whose place or name the notes left to be worked out. */
  unsure: Spot[];
}

export interface Desk {
  finished: Files | null;
  /** The files the student has open, newest first. */
  recent: string[];
  /** Where the last piece of code went in each file, within this step. */
  cursors: ReadonlyMap<string, number>;
}

/** Whether a piece of code can start a file that is not there yet. */
function startsFile(path: string, code: string): boolean {
  return !hasGap(code) && (family(path) !== "js" || /^\s*(?:import|export|const|let|var|function|class|async|describe|suite|\/\/|\/\*|["']use)/m.test(code));
}

function spotsFor(todo: EditTodo, project: Project, finished: Files | null, present: string[]): Spot[] {
  const spots = todo.files.map((said): Spot => ({ said, ...locate(said, project, finished) }));
  // "a new version of playlistStore.getPlaylist()" names a file as surely as its filename does.
  for (const name of todo.names) {
    const declares = new RegExp(`export (?:const|class|function|let) ${name}\\b`);
    const owner = present.find((file) => family(file) === "js" && declares.test(project.read(file)));
    if (owner) spots.unshift({ said: owner, path: owner, from: "project" });
  }
  // Relative imports only make sense from the right folder.
  const imports = [...todo.code.matchAll(/^\s*import[^;]*?from\s*["'](\.[^"']+)["']/gm)].map((match) => match[1]);
  const lost = (spot: Spot) => imports.filter((from) => !present.includes(join(dirname(spot.path), from))).length;
  return imports.length ? spots.sort((a, b) => lost(a) - lost(b)) : spots;
}

/** The file that already has this function or this kind of statement, the one the student had open last first. */
function carryOn(todo: EditTodo, project: Project, present: string[], { recent, cursors }: Desk): (Merged & { path: string }) | null {
  const named = (file: string) =>
    todo.near.includes(basename(file)) ||
    new RegExp(
      basename(file)
        .replace(/\.\w+$/, "")
        .replace(/-/g, "[- ]?"),
      "i"
    ).test(todo.near);
  const order = (file: string) => (named(file) ? -1000 : 0) + (recent.includes(file) ? recent.indexOf(file) : 500);
  const files = present.filter((file) => family(file) === "js").sort((a, b) => order(a) - order(b));
  const newer = files.find((file) => covers(project.read(file), todo.code));
  if (newer) return { path: newer, text: todo.code, how: "whole" };
  for (const addNew of [false, true]) {
    for (const path of files) {
      const existing = project.read(path);
      if (addNew && !kin(existing, todo.code)) continue;
      const merged = merge(path, existing, todo.code, { near: todo.near, addNew, cursor: cursors.get(path) ?? null });
      if (merged?.how === "edited") return { path, ...merged };
    }
  }
  return null;
}

/** Works out which file a piece of code belongs in and what the file then holds. Changes nothing. */
export function place(todo: EditTodo, project: Project, desk: Desk): Placed | null {
  const present = project.files();
  const spots = spotsFor(todo, project, desk.finished, present);
  const code = present.filter((file) => family(file) === "js" || family(file) === "markup" || file === "package.json");
  // Already there: the notes are explaining it, not asking for it.
  const holder = [...spots.map((spot) => spot.path), ...code].find((path) => project.has(path) && contained(project.read(path), todo.code));
  if (holder) return { path: holder, text: project.read(holder), how: "same", unsure: [] };

  const unsure = spots.filter((spot) => spot.from === "slip");
  for (const spot of spots) {
    if (project.has(spot.path)) {
      const merged = merge(spot.path, project.read(spot.path), todo.code, { near: todo.near, cursor: desk.cursors.get(spot.path) ?? null });
      if (merged) return { path: spot.path, ...merged, unsure };
    } else if (startsFile(spot.path, todo.code)) return { path: spot.path, text: todo.code, how: "whole", unsure: [...unsure, spot] };
  }
  const carried = /^(?:js|javascript|)$/.test(todo.lang) ? carryOn(todo, project, present, desk) : null;
  return carried ? { ...carried, unsure } : null;
}
