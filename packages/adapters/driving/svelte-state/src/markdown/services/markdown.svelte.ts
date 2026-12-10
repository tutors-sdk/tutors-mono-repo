/**
 * Markdown processing service with syntax highlighting support.
 * Code is highlighted by Shiki, which loads on demand (code-highlighter.ts).
 * Handles markdown conversion for labs, notes, and learning objects.
 */

import type { Course, Lab, Note, Lo } from "@tutors/tutors-model-lib";
import { convertMdToHtml, filter, markdownIt } from "@tutors/tutors-model-lib";
import { browser } from "$app/env";
import type { MarkdownService } from "../types.ts";
import { rune } from "../../index.svelte.ts";
import { courseProtocolOf } from "@tutors/domain/course/address";

/**
 * The code styles the reader offers, in menu order. Each name is a Shiki theme that
 * shiki-highlighter.ts registers; the themes themselves load with the highlighter.
 */
const codeThemes = [
  { name: "ayu-dark", displayName: "Ayu Dark" },
  { name: "monokai", displayName: "Monokai" },
  { name: "github-dark", displayName: "GitHub Dark" },
  { name: "night-owl", displayName: "Night Owl" },
  { name: "solarized-light", displayName: "Solarized Light" },
  { name: "github-light", displayName: "GitHub Light" },
  { name: "catppuccin-latte", displayName: "Catppuccin Latte" }
];

/** Currently selected code theme */
export const currentCodeTheme = rune("ayu-dark");

// Restore user's preferred code theme
if (browser && localStorage.codeTheme) {
  currentCodeTheme.value = localStorage.codeTheme;
}

const defaultFence = markdownIt.renderer.rules.fence!;
markdownIt.renderer.rules.fence = (tokens: any, idx: any, options: any, env: any, self: any) => {
  const token = tokens[idx];
  if (token.info.trim() === "mermaid") {
    const escaped = token.content.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<div class="mermaid">${escaped}</div>`;
  }
  return defaultFence(tokens, idx, options, env, self);
};

export const markdownService: MarkdownService = {
  /** Available syntax highlighting themes */
  codeThemes: codeThemes,

  /**
   * Sets and persists the syntax highlighting theme
   * @param theme - Theme name to set
   */
  setCodeTheme(theme: string): void {
    if (codeThemes.find((t) => t.name === theme)) {
      currentCodeTheme.value = theme;
    } else {
      currentCodeTheme.value = "ayu-dark";
    }
    localStorage.codeTheme = currentCodeTheme.value;
  },

  /**
   * Converts lab markdown content to HTML
   * Processes the individual steps; the summary is converted once when the Lo tree is built
   * @param course - Course containing the lab
   * @param lab - Lab to convert
   * @param refreshOnly - If true, skips URL processing
   */
  convertLabToHtml(course: Course, lab: Lab, refreshOnly: boolean = false) {
    const url = lab.route.replace(`/lab/${course.courseId}`, course.courseUrl);
    lab?.los?.forEach((step) => {
      if (course.courseUrl && !refreshOnly) {
        step.contentMd = filter(step.contentMd, url, courseProtocolOf(course));
      }
      step.contentHtml = convertMdToHtml(step.contentMd, currentCodeTheme.value);
      step.parentLo = lab;
      step.type = "step";
    });
  },

  /**
   * Converts note markdown content to HTML
   * @param course - Course containing the note
   * @param note - Note to convert
   * @param refreshOnly - If true, skips URL processing
   */
  convertNoteToHtml(course: Course, note: Note, refreshOnly: boolean = false) {
    const url = note.route.replace(`/note/${course.courseId}`, course.courseUrl);
    if (!refreshOnly) {
      note.contentMd = filter(note.contentMd, url, courseProtocolOf(course));
    }
    note.contentHtml = convertMdToHtml(note.contentMd, currentCodeTheme.value);
  },

  /**
   * Converts notebook cells to HTML
   * Processes markdown cells, code cells (with Shiki highlighting), and outputs
   * @param course - Course containing the notebook
   * @param lo - Notebook learning object with cells array
   * @param refreshOnly - If true, skips URL processing
   */
  convertNotebookToHtml(course: Course, lo: Lo, refreshOnly: boolean = false) {
    const notebook = lo as any;
    if (!notebook.cells) return;

    const kernelLang = notebook.kernelLanguage || "python";
    const url = notebook.route?.replace(`/notebook/${course.courseId}`, course.courseUrl) || "";

    for (const cell of notebook.cells) {
      if (cell.cellType === "markdown") {
        let md = cell.source || "";
        if (!refreshOnly) {
          md = filter(md, url, courseProtocolOf(course));
        }
        cell.sourceHtml = convertMdToHtml(md, currentCodeTheme.value);
      } else if (cell.cellType === "code") {
        const fenced = "```" + kernelLang + "\n" + (cell.source || "") + "\n```";
        cell.sourceHtml = convertMdToHtml(fenced, currentCodeTheme.value);
      } else {
        cell.sourceHtml = `<pre class="text-sm font-mono whitespace-pre-wrap">${escapeHtml(cell.source || "")}</pre>`;
      }

      if (cell.outputs && cell.outputs.length > 0) {
        cell.outputsHtml = cell.outputs.map(renderNotebookOutput).join("");
      }
    }
  }
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderNotebookOutput(output: any): string {
  switch (output.outputType) {
    case "stream": {
      const cls = output.name === "stderr" ? "notebook-output-stream notebook-output-stream-stderr" : "notebook-output-stream";
      return `<pre class="${cls}">${escapeHtml(output.text || "")}</pre>`;
    }

    case "execute_result":
    case "display_data": {
      if (!output.data) return "";
      const data = output.data as Record<string, string>;

      if (data["text/html"]) {
        return `<div class="notebook-output-html">${data["text/html"]}</div>`;
      }
      if (data["image/svg+xml"]) {
        return `<div class="notebook-output-image">${data["image/svg+xml"]}</div>`;
      }
      if (data["image/png"]) {
        const src = data["image/png"].startsWith("data:") || data["image/png"].startsWith("http")
          ? data["image/png"]
          : `data:image/png;base64,${data["image/png"]}`;
        return `<div class="notebook-output-image"><img src="${src}" alt="Output" /></div>`;
      }
      if (data["image/jpeg"]) {
        const src = data["image/jpeg"].startsWith("data:") || data["image/jpeg"].startsWith("http")
          ? data["image/jpeg"]
          : `data:image/jpeg;base64,${data["image/jpeg"]}`;
        return `<div class="notebook-output-image"><img src="${src}" alt="Output" /></div>`;
      }
      if (data["text/latex"]) {
        return convertMdToHtml(data["text/latex"], currentCodeTheme.value);
      }
      if (data["text/plain"]) {
        return `<pre class="notebook-output-stream">${escapeHtml(data["text/plain"])}</pre>`;
      }
      return "";
    }

    case "error": {
      const traceback = (output.traceback || [])
        .map((line: string) => line.replace(/\x1b\[[0-9;]*m/g, ""))
        .join("\n");
      return `<pre class="notebook-output-error">${escapeHtml(traceback)}</pre>`;
    }

    default:
      return "";
  }
}
