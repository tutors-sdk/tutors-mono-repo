/**
 * The reader's Shiki highlighter: every grammar and code style it offers.
 * This module is the largest part of the reader a course page can need (about 2.8 MB),
 * so nothing imports it statically: code-highlighter.ts loads it for a course with code.
 */

import ayuDark from "shiki/themes/ayu-dark.mjs";
import catppuccin from "shiki/themes/catppuccin-latte.mjs";
import monokai from "shiki/themes/monokai.mjs";
import solarizedLight from "shiki/themes/solarized-light.mjs";
import nightOwl from "shiki/themes/night-owl.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import githubLight from "shiki/themes/github-light.mjs";
import { createHighlighterCoreSync } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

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

/** The code styles, in the order the state adapter's markdown service lists them */
const themes = [ayuDark, monokai, githubDark, nightOwl, solarizedLight, githubLight, catppuccin];

export function createShikiHighlighter() {
  return createHighlighterCoreSync({ themes, langs: languages, engine: createJavaScriptRegexEngine() });
}
