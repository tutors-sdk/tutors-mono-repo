import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { unzipSync } from "fflate";

interface Heading {
  type: "heading";
  text: string;
  line: number;
}
interface Paragraph {
  type: "para";
  text: string;
  line: number;
}
export interface CodeBlock {
  type: "code";
  lang: string;
  code: string;
  line: number;
}
export type Part = Heading | Paragraph | CodeBlock;

export interface Step {
  /** Path from the course folder, with forward slashes. */
  file: string;
  /** The page's name as students see it: "Setup" for 01.Setup.md, "01" for 01.01.md or 01.md. */
  name: string;
  title: string;
  markdown: string;
  parts: Part[];
  /** Exercises and solutions are for the student to work out, so they are not followed. */
  exercises: boolean;
}

/** The finished project a lab offers for download, by path. */
export type Files = Record<string, Uint8Array>;

export interface Lab {
  id: string;
  title: string;
  steps: Step[];
  finished: Files | null;
}

export interface MissingFile {
  file: string;
  line: number;
  url: string;
}

const FENCE = /^\s{0,3}(~{3,}|`{3,})\s*([\w+-]*)/;
const HEADING = /^\s{0,3}#{1,6}\s(.*)$/;
const byNumberThenName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const forward = (path: string) => path.split(sep).join("/");

function afterFrontMatter(lines: string[]): number {
  if (lines[0] !== "---") return 0;
  return lines.indexOf("---", 1) + 1;
}

/** Splits a markdown page into headings, paragraphs and code blocks, each with its line number. */
export function tokens(markdown: string): Part[] {
  const parts: Part[] = [];
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  let paragraph: string[] = [];
  let paragraphAt = 0;
  const flush = () => {
    if (paragraph.length) parts.push({ type: "para", text: paragraph.join(" "), line: paragraphAt });
    paragraph = [];
  };
  let next = afterFrontMatter(lines);
  while (next < lines.length) {
    const line = lines[next];
    next++;
    const at = next;
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const closing = lines.findIndex((text, i) => i >= at && text.trim().startsWith(fence[1]));
      const end = closing < 0 ? lines.length : closing;
      parts.push({ type: "code", lang: fence[2].toLowerCase(), code: lines.slice(at, end).join("\n"), line: at });
      // "~~~# Next heading" turns up in published notes: the heading is glued to the closing fence.
      const glued = lines[end]?.trim().slice(fence[1].length).trim();
      if (glued?.startsWith("#")) parts.push({ type: "heading", text: glued.replace(/^#+\s*/, ""), line: end + 1 });
      next = end + 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      parts.push({ type: "heading", text: heading[1].trim().replace(/\s#+$/, "").trim(), line: at });
    } else if (!line.trim()) {
      flush();
    } else {
      if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) flush();
      if (!paragraph.length) paragraphAt = at;
      paragraph.push(line.trim());
    }
  }
  flush();
  return parts;
}

const isLab = (name: string) => name.startsWith("book");

/** Every lab in the course, in teaching order. The folder may also be a single lab's own. */
export function readCourse(root: string): Lab[] {
  if (isLab(basename(root))) return [readLab(root, root)];
  const labs: Lab[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort(byNumberThenName)) {
      const path = join(dir, name);
      if (name.startsWith(".") || name === "node_modules" || !statSync(path).isDirectory()) continue;
      if (isLab(name)) labs.push(readLab(path, root));
      else walk(path);
    }
  };
  walk(root);
  return labs;
}

function readLab(dir: string, root: string): Lab {
  const pages = readdirSync(dir)
    .filter((name) => /\.md$/i.test(name))
    .sort(byNumberThenName);
  const steps = pages.map((page): Step => {
    const markdown = readFileSync(join(dir, page), "utf8");
    const parts = tokens(markdown);
    const name = page.replace(/\.md$/i, "").replace(/^\d+\.(?=.)/, "");
    const title = parts.find((part) => part.type === "heading")?.text ?? name;
    return { file: forward(relative(root, join(dir, page))), name, title, markdown, parts, exercises: /exercise|solution/i.test(name) };
  });
  return { id: forward(relative(root, dir)) || basename(dir), title: steps[0]?.name.replace(/-/g, " ") ?? basename(dir), steps, finished: readFinished(dir) };
}

function readFinished(dir: string): Files | null {
  for (const folder of ["archives", "archive"]) {
    const at = join(dir, folder);
    const zip = existsSync(at) ? readdirSync(at).find((name) => name.endsWith(".zip")) : undefined;
    if (zip) return withoutWrapper(unzipSync(readFileSync(join(at, zip))));
  }
  return null;
}

/** Drops the single folder most archives wrap a project in, and what the author's computer added. */
export function withoutWrapper(entries: Files): Files {
  const kept = Object.entries(entries).filter(([path]) => !path.endsWith("/") && !/__MACOSX|\.DS_Store|node_modules\//.test(path));
  const top = new Set(kept.map(([path]) => (path.includes("/") ? path.split("/")[0] : "")));
  const [wrapper] = top;
  const strip = top.size === 1 && wrapper ? wrapper.length + 1 : 0;
  return Object.fromEntries(kept.map(([path, bytes]) => [path.slice(strip), bytes]));
}

const LINK = /(?:\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))+))|(?:<img\s[^<>]*\bsrc="([^"]+)")/g;
const unescaped = (url: string) => url.replace(/(?:%[0-9a-f]{2})+/gi, (code) => Buffer.from(code.replaceAll("%", ""), "hex").toString("utf8"));

/** Pictures and downloads a page points to that are not in the course folder. */
export function missingFiles(lab: Lab, root: string): MissingFile[] {
  const missing: MissingFile[] = [];
  for (const step of lab.steps) {
    let inCode = false;
    step.markdown.split("\n").forEach((text, i) => {
      if (/^\s{0,3}(?:~~~|```)/.test(text)) inCode = !inCode;
      if (inCode) return;
      for (const match of text.matchAll(LINK)) {
        const url = match[1] ?? match[2];
        if (/^(?:[a-z]+:|#|\/)/i.test(url)) continue;
        if (!existsSync(join(root, dirname(step.file), unescaped(url.split(/[#?]/)[0])))) missing.push({ file: step.file, line: i + 1, url });
      }
    });
  }
  return missing;
}
