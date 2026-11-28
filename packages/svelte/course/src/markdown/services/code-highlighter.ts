import { initHighlighter } from "@tutors/tutors-model-lib";

let loading: Promise<void> | undefined;

/**
 * Loads Shiki and registers it with the markdown renderer (Rule 0795). Shiki is imported on
 * demand so a browser only downloads it for a course with code; until it is registered, a
 * fenced block renders as plain escaped code. Await this before converting markdown that may
 * hold code: every conversion after it is synchronous. Safe to call repeatedly.
 */
export function loadCodeHighlighter(): Promise<void> {
  loading ??= import("./shiki-highlighter.ts").then(({ createShikiHighlighter }) => {
    initHighlighter(createShikiHighlighter());
  });
  return loading;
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
