/**
 * The Content-Security-Policy of the five web apps.
 *
 * `script-src` is the part that protects a student: a page runs its own inline script, which SvelteKit names by its
 * hash, and no others. Course text and course data can therefore not add one, whatever gets past the
 * sanitiser. Two features load a script from another site: Adobe's PDF viewer (TalkAdobe.svelte) and Pyodide, which
 * runs notebook exercises (NotebookCodeEditor.svelte).
 *
 * Images, frames, media and data stay open to any address, because a course may use any: a course lives on its
 * lecturer's own site, and a course in development on http://localhost.
 */

/** KaTeX's stylesheet and fonts, which labs, notes and notebooks link. */
const KATEX = 'https://cdn.jsdelivr.net/npm/';

/**
 * For SvelteKit's `csp.directives`.
 *
 * @satisfies {NonNullable<NonNullable<NonNullable<Parameters<typeof import('@sveltejs/kit/vite').sveltekit>[0]>['csp']>['directives']>}
 */
export const cspDirectives = {
  'default-src': ['self'],
  'script-src': ['self', 'wasm-unsafe-eval', 'https://*.adobe.com', 'https://cdn.jsdelivr.net/pyodide/'],
  // Svelte's style attributes, Mermaid's diagrams and KaTeX all write inline styles.
  'style-src': ['self', 'unsafe-inline', 'https://fonts.googleapis.com', KATEX, 'https://*.adobe.com'],
  'font-src': ['self', 'data:', 'https://fonts.gstatic.com', KATEX],
  'img-src': ['self', 'data:', 'blob:', 'https:', 'http:'],
  'media-src': ['self', 'data:', 'blob:', 'https:', 'http:'],
  'frame-src': ['self', 'data:', 'blob:', 'https:', 'http:'],
  'connect-src': ['self', 'data:', 'blob:', 'https:', 'http:', 'wss:', 'ws:'],
  'worker-src': ['self', 'blob:'],
  'object-src': ['none'],
  'base-uri': ['self'],
  // Signing in posts to the reader, which answers with a redirect to GitHub.
  'form-action': ['self', 'https://github.com'],
  'frame-ancestors': ['self']
};

/** For an answer SvelteKit did not render as a page: an API route, a redirect, a health check. */
const NOT_A_PAGE = "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

/**
 * Gives an answer a Content-Security-Policy when SvelteKit has not: it writes one for the pages it renders.
 *
 * @param {Headers} headers
 */
export function ensureContentSecurityPolicy(headers) {
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', NOT_A_PAGE);
}
