/**
 * The reader's renderer: the markdown renderer plus Shiki, loaded on demand (Rule 0795). This is
 * its own entry point (@tutors/render-markdown/shiki) so the generator and the published model
 * library, which bring their own highlighter, never reach Shiki's grammars.
 */
import type { ContentRenderer } from "@tutors/application/ports";
import { markdownRenderer } from "./index.ts";
import { initHighlighter } from "./markdown-utils.ts";

let loading: Promise<void> | undefined;

/**
 * Loads Shiki and registers it with the markdown renderer. Shiki is imported on demand so a
 * browser only downloads it for a course with code; until it is registered, a fenced block
 * renders as plain escaped code. Await this before converting markdown that may hold code:
 * every conversion after it is synchronous. Safe to call repeatedly.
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

export const shikiRenderer: ContentRenderer = { ...markdownRenderer, loadCodeHighlighter };
