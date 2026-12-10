/**
 * The code styles the reader offers (Rules 0829-0832). The list copies Shiki's own catalogue of
 * bundled themes, names only, so an app that never highlights code does not take Shiki's theme
 * table (and its 65 theme chunks) into its build. lazy-code-highlighter.test.ts keeps the copy
 * equal to Shiki's. code-highlighter.ts downloads a style when a page needs it.
 */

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

/** Shiki's bundledThemesInfo for the shiki version this package pins, without the imports. */
export const shikiThemes: CodeTheme[] = [
  { name: "andromeeda", displayName: "Andromeeda", type: "dark" },
  { name: "aurora-x", displayName: "Aurora X", type: "dark" },
  { name: "ayu-dark", displayName: "Ayu Dark", type: "dark" },
  { name: "ayu-light", displayName: "Ayu Light", type: "light" },
  { name: "ayu-mirage", displayName: "Ayu Mirage", type: "dark" },
  { name: "catppuccin-frappe", displayName: "Catppuccin Frappé", type: "dark" },
  { name: "catppuccin-latte", displayName: "Catppuccin Latte", type: "light" },
  { name: "catppuccin-macchiato", displayName: "Catppuccin Macchiato", type: "dark" },
  { name: "catppuccin-mocha", displayName: "Catppuccin Mocha", type: "dark" },
  { name: "dark-plus", displayName: "Dark Plus", type: "dark" },
  { name: "dracula", displayName: "Dracula Theme", type: "dark" },
  { name: "dracula-soft", displayName: "Dracula Theme Soft", type: "dark" },
  { name: "everforest-dark", displayName: "Everforest Dark", type: "dark" },
  { name: "everforest-light", displayName: "Everforest Light", type: "light" },
  { name: "github-dark", displayName: "GitHub Dark", type: "dark" },
  { name: "github-dark-default", displayName: "GitHub Dark Default", type: "dark" },
  { name: "github-dark-dimmed", displayName: "GitHub Dark Dimmed", type: "dark" },
  { name: "github-dark-high-contrast", displayName: "GitHub Dark High Contrast", type: "dark" },
  { name: "github-light", displayName: "GitHub Light", type: "light" },
  { name: "github-light-default", displayName: "GitHub Light Default", type: "light" },
  { name: "github-light-high-contrast", displayName: "GitHub Light High Contrast", type: "light" },
  { name: "gruvbox-dark-hard", displayName: "Gruvbox Dark Hard", type: "dark" },
  { name: "gruvbox-dark-medium", displayName: "Gruvbox Dark Medium", type: "dark" },
  { name: "gruvbox-dark-soft", displayName: "Gruvbox Dark Soft", type: "dark" },
  { name: "gruvbox-light-hard", displayName: "Gruvbox Light Hard", type: "light" },
  { name: "gruvbox-light-medium", displayName: "Gruvbox Light Medium", type: "light" },
  { name: "gruvbox-light-soft", displayName: "Gruvbox Light Soft", type: "light" },
  { name: "horizon", displayName: "Horizon", type: "dark" },
  { name: "horizon-bright", displayName: "Horizon Bright", type: "light" },
  { name: "houston", displayName: "Houston", type: "dark" },
  { name: "kanagawa-dragon", displayName: "Kanagawa Dragon", type: "dark" },
  { name: "kanagawa-lotus", displayName: "Kanagawa Lotus", type: "light" },
  { name: "kanagawa-wave", displayName: "Kanagawa Wave", type: "dark" },
  { name: "laserwave", displayName: "LaserWave", type: "dark" },
  { name: "light-plus", displayName: "Light Plus", type: "light" },
  { name: "material-theme", displayName: "Material Theme", type: "dark" },
  { name: "material-theme-darker", displayName: "Material Theme Darker", type: "dark" },
  { name: "material-theme-lighter", displayName: "Material Theme Lighter", type: "light" },
  { name: "material-theme-ocean", displayName: "Material Theme Ocean", type: "dark" },
  { name: "material-theme-palenight", displayName: "Material Theme Palenight", type: "dark" },
  { name: "min-dark", displayName: "Min Dark", type: "dark" },
  { name: "min-light", displayName: "Min Light", type: "light" },
  { name: "monokai", displayName: "Monokai", type: "dark" },
  { name: "night-owl", displayName: "Night Owl", type: "dark" },
  { name: "night-owl-light", displayName: "Night Owl Light", type: "light" },
  { name: "nord", displayName: "Nord", type: "dark" },
  { name: "one-dark-pro", displayName: "One Dark Pro", type: "dark" },
  { name: "one-light", displayName: "One Light", type: "light" },
  { name: "plastic", displayName: "Plastic", type: "dark" },
  { name: "poimandres", displayName: "Poimandres", type: "dark" },
  { name: "red", displayName: "Red", type: "dark" },
  { name: "rose-pine", displayName: "Rosé Pine", type: "dark" },
  { name: "rose-pine-dawn", displayName: "Rosé Pine Dawn", type: "light" },
  { name: "rose-pine-moon", displayName: "Rosé Pine Moon", type: "dark" },
  { name: "slack-dark", displayName: "Slack Dark", type: "dark" },
  { name: "slack-ochin", displayName: "Slack Ochin", type: "light" },
  { name: "snazzy-light", displayName: "Snazzy Light", type: "light" },
  { name: "solarized-dark", displayName: "Solarized Dark", type: "dark" },
  { name: "solarized-light", displayName: "Solarized Light", type: "light" },
  { name: "synthwave-84", displayName: "Synthwave '84", type: "dark" },
  { name: "tokyo-night", displayName: "Tokyo Night", type: "dark" },
  { name: "vesper", displayName: "Vesper", type: "dark" },
  { name: "vitesse-black", displayName: "Vitesse Black", type: "dark" },
  { name: "vitesse-dark", displayName: "Vitesse Dark", type: "dark" },
  { name: "vitesse-light", displayName: "Vitesse Light", type: "light" }
];

// Shiki lists its themes by id, which already puts their names in order.
const bundled = shikiThemes;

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
