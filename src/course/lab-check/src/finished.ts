/** Finds fixes in the author's own finished projects, by where they differ from what the notes produced. */
import { posix } from "node:path";
import type { Fix } from "./explain.ts";
import { alike } from "./merge.ts";
import type { Project } from "./project.ts";
import type { Lab } from "./read.ts";

/** One place where two versions of a file differ: lines to take out at a row, and lines to put there. */
export interface Hunk {
  row: number;
  take: string[];
  put: string[];
}

export function hunks(now: string, then: string): Hunk[] {
  const a = now.trimEnd().split("\n");
  const b = then.replaceAll("\r", "").trimEnd().split("\n");
  const same = (i: number, j: number) => i < a.length && j < b.length && a[i].trim() === b[j].trim();
  // common[i][j] is how many lines the files share from line i of one and line j of the other.
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) common[i][j] = same(i, j) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (same(i, j)) {
      i++;
      j++;
      continue;
    }
    const hunk: Hunk = { row: i, take: [], put: [] };
    while ((i < a.length || j < b.length) && !same(i, j)) {
      if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) hunk.take.push(a[i++]);
      else hunk.put.push(b[j++]);
    }
    if ([...hunk.take, ...hunk.put].some((line) => line.trim())) out.push(hunk);
  }
  return out;
}

export const applyHunk = (text: string, { row, take, put }: Hunk) =>
  text
    .split("\n")
    .toSpliced(row, take.length, ...put)
    .join("\n");

const BLAMED = /["'`]([A-Za-z_$][\w$.-]{2,})["'`]|\b([A-Za-z_$][\w$]*) is not (?:defined|a function)/g;
const CODE = /\.(?:[cm]?js|hbs|html)$|^\.env/;
const trimmed = (lines: string[]) => lines.map((line) => line.trim()).filter(Boolean);

function wording(file: string, take: string, put: string): Pick<Fix, "text" | "before" | "after"> {
  const at = `In ${posix.basename(file)}, `;
  if (take && put) return { text: `${at}change ${take} to ${put}`, before: take, after: put };
  return put ? { text: `${at}add ${put}`, after: put } : { text: `${at}take out ${take}`, before: take };
}

/** The lines of `file` that name a word the error complains about, each with the author's version most like it. */
function pointedAt(evidence: string, mine: string[], theirs: string[]): { row: number; take: string; put: string }[] {
  const blamed = [...evidence.matchAll(BLAMED)].map((match) => match[1] ?? match[2]);
  const own = new Set(trimmed(mine));
  const changed = trimmed(theirs).filter((line) => !own.has(line));
  return mine.flatMap((line, row) => {
    if (!blamed.some((word) => new RegExp(`(?<![\\w$])${word.replace(/[^\w]/g, "\\$&")}(?![\\w$])`).test(line))) return [];
    const [best] = changed.map((put) => ({ put, score: alike(line, put) })).sort((x, y) => y.score - x.score);
    return best && best.score >= 0.5 ? [{ row, take: line.trim(), put: best.put }] : [];
  });
}

/** Fixes to try, those that change what the error points at first. `labs` starts with the lab being followed. */
export function fromFinished(evidence: string, project: Project, labs: Lab[], limit = 14): Fix[] {
  const fixes = new Map<string, Fix>();
  const add = (fix: Fix) => {
    if (!fixes.has(fix.text)) fixes.set(fix.text, fix);
  };
  for (const [position, lab] of labs.entries()) {
    const finished = Object.entries(lab.finished ?? {}).filter(([file]) => CODE.test(file) && project.has(file));
    for (const [file, bytes] of finished) {
      const mine = project.read(file);
      const theirs = new TextDecoder().decode(bytes);
      for (const { row, take, put } of pointedAt(evidence, mine.split("\n"), theirs.split("\n"))) {
        add({
          kind: "finished",
          from: lab.title,
          pointed: true,
          file,
          row: row + 1,
          ...wording(file, take, put),
          apply: async (p) =>
            p.write(
              file,
              p.read(file).replace(take, () => put)
            )
        });
      }
      // Later labs move on to other things, so only this lab's own finished project is compared all through.
      if (position > 0) continue;
      for (const hunk of hunks(mine, theirs)) {
        const take = trimmed(hunk.take);
        const put = trimmed(hunk.put);
        if (take.length > 6 || put.length > 6) continue;
        add({
          kind: "finished",
          from: lab.title,
          pointed: false,
          file,
          row: hunk.row + 1,
          ...wording(file, take.join(" "), put.join(" ")),
          apply: async (p) => p.write(file, applyHunk(p.read(file), hunk))
        });
      }
    }
  }
  return [...fixes.values()].sort((a, b) => Number(b.pointed) - Number(a.pointed)).slice(0, limit);
}
