import { initHighlighter } from "@tutors/tutors-model-lib";
import type { CodeHighlighter } from "./shiki-highlighter.ts";
import { AUTO_CODE_THEME, currentCodeTheme, themesFor } from "./code-themes.ts";

let loading: Promise<CodeHighlighter> | undefined;

/**
 * Loads Shiki and registers it with the markdown renderer (Rule 0795). Shiki is imported on
 * demand so a browser only downloads it for a course with code; until it is registered, a
 * fenced block renders as plain escaped code. Await this before converting markdown that may
 * hold code: every conversion after it is synchronous. Safe to call repeatedly.
 */
export async function loadCodeHighlighter(): Promise<void> {
  loading ??= import("./shiki-highlighter.ts").then(async ({ createShikiHighlighter }) => {
    // Match light/dark's pair always loads too: the model renders some text (course and topic
    // summaries) with its default ayu-dark, whatever style a student chose.
    const highlighter = await createShikiHighlighter([...themesFor(AUTO_CODE_THEME), ...themesFor(currentCodeTheme.value)]);
    initHighlighter(highlighter);
    return highlighter;
  });
  await loading;
}

/**
 * Downloads a code style's colours before the reader draws code in it (Rule 0832). Before a page
 * has asked for the highlighter there is nothing to do: it downloads the current style when it loads.
 */
export async function prepareCodeTheme(name: string): Promise<void> {
  if (!loading) return;
  const highlighter = await loading;
  await highlighter.loadThemes(themesFor(name));
}

/** The Shiki themes the highlighter has downloaded so far, none before a page asks for it. */
export async function loadedCodeThemes(): Promise<string[]> {
  return loading ? (await loading).loadedThemes() : [];
}

/** True once a page has asked for the highlighter. */
export function codeHighlighterRequested(): boolean {
  return loading !== undefined;
}

/** A line that opens or closes a fence, after any blockquote or list markers in front of it. */
const FENCE = /^[ \t>*+\-\d.)]*(`{3,}|~{3,})(.*)/;

/**
 * False only when the text renders identically with or without the highlighter: markdown
 * hands code to it only from a fenced block, and the reader draws a `mermaid` fence itself
 * (markdown.svelte.ts). The text may be tutors.json, where a newline is written as \n and
 * each markdown value starts after a quote.
 */
export function mayContainCode(text: string): boolean {
  if (!text.includes("```") && !text.includes("~~~")) return false;
  let open: string | undefined;
  // Splitting at quotes too starts each JSON string value on a line of its own.
  for (const line of text.replaceAll("\\n", "\n").split(/\n|"/)) {
    const fence = FENCE.exec(line);
    if (!fence) continue;
    const [, marks, info] = fence;
    if (open === undefined) {
      if (info.trim() !== "mermaid") return true;
      open = marks;
    } else if (marks[0] === open[0] && marks.length >= open.length && info.trim() === "") {
      open = undefined;
    }
  }
  return false;
}

/** A notebook needs the highlighter for a code cell, or for code in a markdown cell. */
export function notebookMayContainCode(notebook: { cells?: { cellType?: string; source?: string }[] }): boolean {
  return notebook.cells?.some((cell) => cell.cellType === "code" || (cell.cellType === "markdown" && mayContainCode(cell.source ?? ""))) ?? false;
}
