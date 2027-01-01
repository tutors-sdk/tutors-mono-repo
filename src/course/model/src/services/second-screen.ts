import type { Composite, Lo } from "../types/index.ts";
import { flattenLos } from "../utils/lo-utils.ts";

/** Something a student can put on their second screen: a talk, a note, or a video. */
export type SecondScreenItem = { title: string; type: string; route: string };

type Pairing = { show?: string; steps: Map<string, string> };

const TALKS = new Set(["talk", "paneltalk"]);
// A panel note is read in its topic and has no page of its own.
const PAGES = new Set([...TALKS, "note"]);

/** The folders below the course that hold a learning object. A video's address ends in the video's id, which is no folder. */
function folderOf(lo: Lo): string[] {
  const [, kind, , ...folders] = lo.route.split("/");
  return kind === "video" ? folders.slice(0, -1) : folders;
}

/** Everything in the topic (or, for a lab outside any topic, the top-level unit) that holds the lab, in course order. */
function neighbours(lab: Lo): Lo[] {
  let top = lab;
  while (top.type !== "topic" && top.parentLo && top.parentLo.type !== "course") top = top.parentLo;
  return top === lab ? [lab] : flattenLos((top as Composite).los);
}

function itemsOf(lo: Lo): SecondScreenItem[] {
  const items: SecondScreenItem[] = [];
  if (PAGES.has(lo.type) && lo.route !== lo.video) items.push({ title: lo.title, type: lo.type, route: lo.route });
  if (lo.video) items.push({ title: lo.title, type: "video", route: lo.video });
  return items;
}

/** The talks, notes and videos of the lab's topic that `visible` lets this student see, in course order. */
export function secondScreenItems(lab: Lo, visible: (lo: Lo) => boolean): SecondScreenItem[] {
  return neighbours(lab).filter(visible).flatMap(itemsOf);
}

/** A step as its address names it: a lecturer may also write its file name, "01.Setup" or "01.Setup.md". */
function stepName(name: string): string {
  return name.replace(/^\d+\./, "").replace(/\.md$/, "");
}

/** What the lecturer wrote under `secondScreen:` in the front matter of the lab's first step. */
function pairingOf(lab: Lo): Pairing {
  const written: unknown = lab.frontMatter?.secondScreen;
  if (typeof written === "string") return { show: written, steps: new Map() };
  if (typeof written !== "object" || written === null) return { steps: new Map() };
  const { show, steps } = written as { show?: unknown; steps?: unknown };
  const named = typeof steps === "object" && steps !== null ? Object.entries(steps).filter((entry): entry is [string, string] => typeof entry[1] === "string") : [];
  return { show: typeof show === "string" ? show : undefined, steps: new Map(named.map(([step, target]) => [stepName(step), target])) };
}

/**
 * The address of a pairing such as "talk-1", "unit-2/talk-1" or "talk-1#12" (slide 12). The folder beside the lab
 * wins; anywhere else in the topic it has to be the only one of that name.
 */
function resolve(lab: Lo, written: string, visible: (lo: Lo) => boolean): string | undefined {
  const [name, slide] = written.trim().split("#");
  const wanted = name.split("/").filter((part) => part !== "");
  if (wanted.length === 0) return undefined;
  const matches = neighbours(lab).filter((lo) => lo !== lab && itemsOf(lo).length > 0 && folderOf(lo).slice(-wanted.length).join("/") === wanted.join("/"));
  const beside = matches.find((lo) => lo.parentLo === lab.parentLo);
  const target = beside ?? (matches.length === 1 ? matches[0] : undefined);
  if (!target || !visible(target)) return undefined;
  const { route } = itemsOf(target)[0];
  return /^[1-9]\d*$/.test(slide ?? "") ? `${route}#slide-${slide}` : route;
}

/** What the lecturer paired with one step of the lab, if anything. */
export function secondScreenForStep(lab: Lo, step: string, visible: (lo: Lo) => boolean): string | undefined {
  const written = pairingOf(lab).steps.get(step);
  return written === undefined ? undefined : resolve(lab, written, visible);
}

/** What goes beside the lab as a whole: what the lecturer paired with it, or else the only talk in its own folder. */
export function secondScreenForLab(lab: Lo, visible: (lo: Lo) => boolean): string | undefined {
  const { show } = pairingOf(lab);
  const paired = show === undefined ? undefined : resolve(lab, show, visible);
  if (paired) return paired;
  const talks = neighbours(lab).filter((lo) => TALKS.has(lo.type) && lo.parentLo === lab.parentLo && visible(lo));
  return talks.length === 1 ? itemsOf(talks[0])[0]?.route : undefined;
}

/** The slide a page's address asks for with "#slide-12", or undefined. */
export function slideOf(hash: string): number | undefined {
  const slide = /^#slide-([1-9]\d*)$/.exec(hash)?.[1];
  return slide === undefined ? undefined : Number(slide);
}
