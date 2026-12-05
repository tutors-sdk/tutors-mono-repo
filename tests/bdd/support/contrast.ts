/**
 * WCAG 2 contrast for a theme's Paper roles (theme-overrides.css), read from the
 * `light-dark(#light, #dark)` values in its `[data-theme="<name>"]` block.
 */
const BACKGROUNDS = ["ui-canvas", "ui-surface", "ui-selected", "ui-raised"];
/** Roles that are not text drawn on a background: the backgrounds, borders and the text on the brand fill. */
const NOT_TEXT = new Set([...BACKGROUNDS, "ui-on-brand", "ui-border", "ui-control-border"]);

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The `--name: light-dark(#x, #y)` pairs of the theme's last block in `css`. */
export function themeRoles(css: string, theme: string): Map<string, [string, string]> {
  const start = css.lastIndexOf(`[data-theme="${theme}"] {`);
  if (start < 0) throw new Error(`no [data-theme="${theme}"] block`);
  const block = css.slice(start, css.indexOf("}", start));
  const roles = new Map<string, [string, string]>();
  for (const [, name, light, dark] of block.matchAll(/--([\w-]+):\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/g)) roles.set(name, [light, dark]);
  return roles;
}

/** Every text role, in each mode, that falls under `ratio` against a background role; plus brand fills under it. */
export function contrastFindings(css: string, theme: string, ratio: number): string[] {
  const roles = themeRoles(css, theme);
  const findings: string[] = [];
  for (const [mode, i] of [
    ["light", 0],
    ["dark", 1]
  ] as const) {
    for (const background of BACKGROUNDS) {
      if (!roles.has(background)) findings.push(`${background} missing`);
    }
    for (const [name, values] of roles) {
      if (NOT_TEXT.has(name)) continue;
      for (const background of BACKGROUNDS) {
        const value = roles.get(background);
        if (!value) continue;
        const r = contrast(values[i], value[i]);
        if (r < ratio) findings.push(`${mode}: --${name} on --${background} is ${r.toFixed(2)}:1`);
      }
    }
    const onBrand = roles.get("ui-on-brand");
    for (const fill of ["ui-brand", "ui-brand-hover", "ui-brand-pressed"]) {
      const value = roles.get(fill);
      if (onBrand && value && contrast(onBrand[i], value[i]) < ratio) findings.push(`${mode}: --ui-on-brand on --${fill} is ${contrast(onBrand[i], value[i]).toFixed(2)}:1`);
    }
  }
  return findings;
}
