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

/**
 * False only when the text renders identically with or without the highlighter: markdown
 * hands code to it only from a fenced block, and every fence starts with ``` or ~~~.
 */
export function mayContainCode(text: string): boolean {
  return text.includes("```") || text.includes("~~~");
}
