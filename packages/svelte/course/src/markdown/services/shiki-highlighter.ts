/**
 * The reader's Shiki highlighter: every grammar it offers, and the code styles a page has asked for.
 * This module is the largest part of the reader a course page can need, so nothing imports it
 * statically: code-highlighter.ts loads it for a course with code. Each code style is a separate
 * download, fetched when a student chooses it (Rule 0832).
 */

import { createHighlighterCore, type HighlighterCore, type ShikiTransformer } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { bundledThemes } from "shiki/themes";
import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationWordHighlight
} from "@shikijs/transformers";
import { AUTO_CODE_THEME, AUTO_CODE_THEME_PAIR } from "./code-themes.ts";

import js from "shiki/langs/javascript.mjs";
import ts from "shiki/langs/typescript.mjs";
import css from "shiki/langs/css.mjs";
import html from "shiki/langs/html.mjs";
import json from "shiki/langs/json.mjs";
import yaml from "shiki/langs/yaml.mjs";
import markdown from "shiki/langs/markdown.mjs";
import bash from "shiki/langs/bash.mjs";
import python from "shiki/langs/python.mjs";
import sql from "shiki/langs/sql.mjs";
import java from "shiki/langs/java.mjs";
import kotlin from "shiki/langs/kotlin.mjs";
import csharp from "shiki/langs/csharp.mjs";
import c from "shiki/langs/c.mjs";
import cpp from "shiki/langs/cpp.mjs";
import go from "shiki/langs/go.mjs";
import rust from "shiki/langs/rust.mjs";
import php from "shiki/langs/php.mjs";
import ruby from "shiki/langs/ruby.mjs";
import swift from "shiki/langs/swift.mjs";
import dockerfile from "shiki/langs/dockerfile.mjs";
import jsx from "shiki/langs/jsx.mjs";
import svelte from "shiki/langs/svelte.mjs";
import haskell from "shiki/langs/haskell.mjs";
import scala from "shiki/langs/scala.mjs";
import powershell from "shiki/langs/powershell.mjs";
import r from "shiki/langs/r.mjs";
import shell from "shiki/langs/shell.mjs";
import xml from "shiki/langs/xml.mjs";
import vue from "shiki/langs/vue.mjs";

/** Supported programming languages for syntax highlighting */
const languages = [
  js,
  ts,
  css,
  html,
  json,
  yaml,
  markdown,
  bash,
  python,
  sql,
  java,
  kotlin,
  csharp,
  c,
  cpp,
  go,
  rust,
  php,
  ruby,
  swift,
  dockerfile,
  jsx,
  svelte,
  haskell,
  scala,
  powershell,
  r,
  shell,
  vue,
  xml
];

/** Options the markdown renderer passes for one fenced block; meta.__raw is the info string after the language. */
interface CodeToHtmlOptions {
  lang: string;
  theme: string;
  transformers?: ShikiTransformer[];
  meta?: { __raw?: string };
}

/** `showLineNumbers` or `showLineNumbers=12` in the info string (Rule 0824). */
const LINE_NUMBERS = /(?:^|\s)showLineNumbers(?:=(\d+))?(?=\s|$)/;

/** Numbers lines with a CSS counter, so copying the code never copies the numbers. */
function lineNumbers(): ShikiTransformer {
  return {
    name: "tutors:line-numbers",
    pre(node) {
      const match = LINE_NUMBERS.exec(this.options.meta?.__raw ?? "");
      if (!match) return;
      this.addClassToHast(node, "line-numbers");
      const start = match[1] ? Number(match[1]) : 1;
      const style = typeof node.properties.style === "string" ? node.properties.style : "";
      node.properties.style = `${style}${style && !style.endsWith(";") ? ";" : ""}--line-start:${start - 1}`;
    }
  };
}

/** Marks lines from braces in the info string and from `// [!code ...]` comments (Rules 0825, 0826). */
const lineMarks: ShikiTransformer[] = [
  transformerMetaHighlight(),
  transformerNotationHighlight(),
  transformerNotationFocus(),
  transformerNotationDiff(),
  transformerNotationErrorLevel(),
  transformerNotationWordHighlight(),
  lineNumbers()
];

export interface CodeHighlighter {
  codeToHtml(code: string, options: CodeToHtmlOptions): string;
  /** Downloads Shiki themes the highlighter does not have yet. */
  loadThemes(names: string[]): Promise<void>;
  loadedThemes(): string[];
}

/**
 * Creates the highlighter with the Shiki themes named. Match light/dark is drawn with
 * both of its themes' colours in CSS light-dark(), so the page's colour scheme picks one and a
 * change of mode needs no new HTML (Rule 0829).
 */
export async function createShikiHighlighter(themes: string[]): Promise<CodeHighlighter> {
  const shiki: HighlighterCore = await createHighlighterCore({ themes: [], langs: languages, engine: createJavaScriptRegexEngine() });

  async function loadThemes(names: string[]) {
    const missing = names.filter((name) => !shiki.getLoadedThemes().includes(name) && name in bundledThemes);
    await Promise.all(missing.map((name) => shiki.loadTheme(bundledThemes[name as keyof typeof bundledThemes])));
  }
  await loadThemes(themes);

  return {
    loadThemes,
    loadedThemes: () => shiki.getLoadedThemes(),
    codeToHtml(code, { lang, theme, transformers = [], meta }) {
      // A style not downloaded yet draws as Match light/dark rather than failing the page.
      const usable = theme === AUTO_CODE_THEME || shiki.getLoadedThemes().includes(theme);
      const style =
        !usable || theme === AUTO_CODE_THEME
          ? { themes: { light: AUTO_CODE_THEME_PAIR.light, dark: AUTO_CODE_THEME_PAIR.dark }, defaultColor: "light-dark()" as const }
          : { theme };
      // markdown-it hands over a fence's code with its final newline, which Shiki would draw as one more (numbered) line.
      return shiki.codeToHtml(code.replace(/\n$/, ""), { lang, meta, ...style, transformers: [...lineMarks, ...transformers] });
    }
  };
}
