/**
 * The code styles the reader offers (Rules 0829-0832). The list is Shiki's own catalogue of
 * bundled themes: a small table of names, with each theme's colours behind a dynamic import, so
 * nothing here downloads a theme. code-highlighter.ts downloads a style when a page needs it.
 */

import { bundledThemesInfo } from "shiki/themes";
import { browser } from "$app/env";
import { rune } from "@tutors/runes";

/** The code style that follows the page: light code on a light page, dark code on a dark one. */
export const AUTO_CODE_THEME = "auto";

/** The pair Match light/dark uses. Ayu Dark was the reader's only default before it. */
export const AUTO_CODE_THEME_PAIR = { light: "github-light", dark: "ayu-dark" } as const;

export interface CodeTheme {
  name: string;
  displayName: string;
  /** "auto" for Match light/dark, otherwise the theme's own type. */
  type: "auto" | "light" | "dark";
}

const bundled: CodeTheme[] = bundledThemesInfo
  .map(({ id, displayName, type }) => ({ name: id, displayName, type }))
  .sort((a, b) => a.displayName.localeCompare(b.displayName));

/** Every code style, in menu order: Match light/dark, then the light styles, then the dark. */
export const codeThemes: CodeTheme[] = [
  { name: AUTO_CODE_THEME, displayName: "Match light/dark", type: "auto" },
  ...bundled.filter((theme) => theme.type === "light"),
  ...bundled.filter((theme) => theme.type === "dark")
];

export function isCodeTheme(name: string | undefined): name is string {
  return codeThemes.some((theme) => theme.name === name);
}

/** The code style to start with: the one a student chose, or Match light/dark (Rule 0830). */
export function storedCodeTheme(stored: string | undefined): string {
  return isCodeTheme(stored) ? stored : AUTO_CODE_THEME;
}

/** The Shiki themes a code style needs downloaded. */
export function themesFor(name: string): string[] {
  return name === AUTO_CODE_THEME ? [AUTO_CODE_THEME_PAIR.light, AUTO_CODE_THEME_PAIR.dark] : [name];
}

/** True when code in this style is drawn on a dark background, given whether the page is dark. */
export function codeThemeIsDark(name: string, pageIsDark: boolean): boolean {
  if (name === AUTO_CODE_THEME) return pageIsDark;
  return codeThemes.find((theme) => theme.name === name)?.type === "dark";
}

/** Currently selected code style */
export const currentCodeTheme = rune(storedCodeTheme(browser ? localStorage.codeTheme : undefined));
