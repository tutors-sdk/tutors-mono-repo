import { posix } from "node:path";
import type { CodeBlock, Part, Step } from "./read.ts";

/** Type these commands. `fails` when the notes say to expect an error. */
export interface RunTodo {
  do: "run";
  commands: string[];
  line: number;
  fails: boolean;
}
/** Put this code in one of `files`, best guess first. */
export interface EditTodo {
  do: "edit";
  code: string;
  lang: string;
  line: number;
  files: string[];
  /** The words around the block, which can name a function or a file. */
  near: string;
  /** Objects the sentence before the block names with a method: `playlistStore.getAll()`. */
  names: string[];
  /** The block shows a result to compare with, not something to type. */
  describes: boolean;
  /** The code sits in a sentence, outside any code block. */
  loose: boolean;
}
/** Run what you have so far. */
export interface TryTodo {
  do: "try";
  line: number;
  fails: boolean;
  text: string;
  tests: boolean;
}
interface SkipTodo {
  do: "skip";
  why: string;
  line: number;
}
export type Todo = RunTodo | EditTodo | TryTodo | SkipTodo;

export type Family = "js" | "json" | "markup" | "plain" | "other";

const COMMAND = /^\s*(?:\$\s*)?(?:npm|npx|yarn|pnpm|node|git|mkdir|cd|touch|cp|mv|python3?|pip3?|java|javac|mvn|gradle|\.\/gradlew)\b/;
const EXTENSIONS = "js|mjs|cjs|ts|json|hbs|html|css|svelte|jsx|tsx|py|java|yaml|yml|ejs|md|txt|sql|rest";
const FILE = new RegExp(`^(?:\\.{0,2}/)?(?:[\\w.@-]+/)*(?:[\\w@-][\\w.@-]*\\.(?:${EXTENSIONS})|\\.(?:env|git|eslint|prettier|babel|npm|nvm)[\\w.-]*)$`, "i");
const TERMINAL = /^(?:bash|sh|shell|console|zsh|terminal)$/;
const UNMARKED = /^(?:text)?$/;

const FAILS =
  /\bwill (?:most likely |probably |now )?(?:see it )?fail\b|\b(?:it|this|test|tests|app) (?:now )?fails\b|strange error|see (?:an|this|the following) (?:[\w ]+ )?error|"almost" work|tests will fail|failure will be reported|failure is/i;
const WORKS =
  /\bshould (?:now |all |also )*(?:pass|work|run|be able|be available|appear|look|see|display)\b|\btests? should\b|works? as (?:expected|before)|\bverify\b|make sure\b|\btry (?:this|it|these)\b|\btest these\b|\brun(?:ning)? the app\b|\bif you (?:run|experiment with) the app|\bstart \(or restart\)|check that/i;
const EXPERIMENT = /\btry the following anywhere\b|\bas an experiment\b|\bto see what an error\b|\bcomment out\b/i;
const DESCRIBES = /\b(?:appear|extend|will generate|will be to generate|looks? like|has been|have been|we have|the above|already|currently|in the above)\b/i;
const FAILED_OUTPUT = /\b[1-9]\d* failing\b|\bERR!|\berrors?\b.*\bproblem|✖ \d+ problem/i;

/** The file a heading or a word names, or null: "src/server.js", "package.json (Mac/Linux)". */
export function fileIn(text: string): string | null {
  const bare = text
    .replace(/[`*]/g, "")
    .replace(/\([^()]*\)/g, "")
    .trim()
    .replace(/:$/, "")
    .trim();
  return FILE.test(bare) ? bare.replace(/^\.\//, "") : null;
}

function filesMentioned(text: string): string[] {
  return text
    .split(/[\s,;()"']+/)
    .map((word) => fileIn(word.replace(/\.$/, "")))
    .filter((file) => file !== null)
    .reverse();
}

export function family(name: string): Family {
  if (/\.[cm]?[jt]sx?$/i.test(name)) return "js";
  if (/\.json$/i.test(name)) return "json";
  if (/\.(?:hbs|html|svelte|ejs)$/i.test(name)) return "markup";
  if (posix.basename(name).startsWith(".") || /\.(?:txt|md|ya?ml)$/i.test(name)) return "plain";
  return "other";
}

/** Whether a block marked `lang` could belong in the file. Blocks are often mislabelled, so this rules out only the impossible. */
function fits(name: string, { lang, code }: CodeBlock): boolean {
  switch (family(name)) {
    case "js":
      return !/^(?:html|handlebars|hbs|json)$/.test(lang) || /^[ \t]*(?:import|export|const|\.\.\.)/m.test(code);
    case "json":
      return /^\s*["{[]/.test(code);
    case "markup":
      return /^\s*[<{.]/.test(code) && !/^\s*\{\s*(?:method|valid|isValid)/.test(code);
    case "plain":
      return UNMARKED.test(lang) || TERMINAL.test(lang) || /^(?:env|ini|dotenv|ignore|yaml|yml)$/.test(lang);
    default:
      return true;
  }
}

const unbold = (text: string) => text.replaceAll("**", "");

/** The paragraphs touching a part, going one way, nearest first. */
function neighbours(parts: Part[], from: number, by: 1 | -1): string[] {
  const texts: string[] = [];
  for (let i = from + by, part = parts[i]; part?.type === "para"; i += by, part = parts[i]) texts.push(unbold(part.text));
  return texts;
}

/** "npm install will extend package.json as follows" shows a result; "change the scripts to" asks for an edit. */
function showsResult(intro: string): boolean {
  return DESCRIBES.test(intro) && !/\b(?:change|replace|modify|introduce an?)\b/i.test(intro);
}

/** What one step asks the student to do, in page order. A last "try" stands for running what the step has built. */
export function todos(step: Pick<Step, "parts">): Todo[] {
  const out: Todo[] = [];
  const { parts } = step;
  let heading = null as string | null;
  let headingText = "";
  let windows = false;
  let experiment = false;
  let attempt = null as TryTodo | null;

  const paragraph = (raw: string, line: number) => {
    const text = unbold(raw);
    if (/^(?:on|for)\s+windows/i.test(text) || /\bon windows machines\b/i.test(text)) windows = true;
    else if (/^(?:on|for)\s+(?:mac|linux)/i.test(text)) windows = false;
    const imports = [...raw.matchAll(/(?:^|\.\.\.\s*)(import\s[^;]+?from\s*["'][^"']+["'];?)/g)].map((match) => match[1]);
    if (imports.length && heading) {
      out.push({ do: "edit", code: imports.join("\n"), lang: "js", line, files: [heading], near: headingText, names: [], describes: false, loose: true });
      return;
    }
    if (experiment || windows || EXPERIMENT.test(text)) return;
    const fails = FAILS.test(text);
    if (!fails && !WORKS.test(text) && !/https?:\/\/localhost/.test(text)) return;
    // Tests are run each time the notes mention their outcome; an app is tried once the step is complete.
    const tests = /\btests?\b/i.test(text) && !/\btry this new test\b/i.test(text);
    const next: TryTodo = { do: "try", line, fails, text, tests };
    if (tests) out.push(next);
    attempt = tests ? null : next;
  };

  const block = (part: CodeBlock, index: number) => {
    const { code, lang, line } = part;
    const before = neighbours(parts, index, -1);
    const lead = before[0] ?? "";
    if (windows || /^if so\b/i.test(lead)) {
      windows = false;
      out.push({ do: "skip", why: "Windows only", line });
      return;
    }
    if (experiment || EXPERIMENT.test(before.join(" "))) {
      experiment = true;
      out.push({ do: "skip", why: "an experiment", line });
      return;
    }
    const remark = TERMINAL.test(lang) ? /^\s*(?:#|$)/ : /^\s*$/;
    const first = code.split("\n").find((text) => !remark.test(text)) ?? "";
    const listing = heading !== null && family(heading) === "plain" && !before.length;
    if (COMMAND.test(first) && !listing) {
      const commands = code
        .split("\n")
        .map((text) => text.trim().replace(/^\$\s*/, ""))
        .filter((text) => text && !text.startsWith("#"));
      out.push({ do: "run", commands, line, fails: FAILS.test(neighbours(parts, index, 1)[0] ?? "") });
      return;
    }

    const said = [...before].reverse().join(" ");
    const files = [...new Set([...filesMentioned(said), ...(heading ? [heading] : [])])].filter((file) => fits(file, part));
    if (!before.length && heading && files.includes(heading)) files.sort((a, b) => Number(b === heading) - Number(a === heading));
    const terminal = TERMINAL.test(lang) && !files.some((file) => family(file) === "plain");
    if (terminal || (!files.length && UNMARKED.test(lang))) {
      const previous = out.at(-1);
      if ((previous?.do === "run" || previous?.do === "try") && FAILED_OUTPUT.test(code)) previous.fails = true;
      return;
    }
    if (!code.trim()) return;
    const above = parts.slice(0, index).findLast((other) => other.type === "para")?.text ?? "";
    const intro = before.length ? [lead, before[1] ?? ""].join(" ") : unbold(above);
    out.push({
      do: "edit",
      code,
      lang,
      line,
      files,
      near: [headingText, said].join(" "),
      names: [...lead.matchAll(/\b([a-z]\w+)\.\w+\s*\(/g)].map((match) => match[1]),
      describes: files.some((file) => file.endsWith("package.json")) && showsResult(intro),
      loose: false
    });
  };

  parts.forEach((part, index) => {
    if (part.type === "para") paragraph(part.text, part.line);
    else if (part.type === "code") block(part, index);
    else {
      heading = fileIn(part.text);
      headingText = part.text;
      experiment = false;
      windows = /windows/i.test(part.text) && !/mac|linux/i.test(part.text);
    }
  });
  if (attempt) out.push(attempt);
  return out;
}
