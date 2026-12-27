# The API site

<https://tutors-sdk.github.io/tutors-mono-repo/> is a map of the code, generated from the code: a page for every
package under `src/`, every name a package exports, every Svelte component and every route of the web apps. It is
rebuilt on each push to `main`, so it describes `main`, not the last release.

[ARCHITECTURE.md](../ARCHITECTURE.md) says why the code is laid out as it is. The site says what is in it.

## For people

Search for a name, or start from its package. A name's page shows how to import it, its signature, its doc comment and
a link to its source line. A package's page lists what it uses, what uses it and everything it exports.

## For AI agents

| File | What it holds |
|---|---|
| [`llms.txt`](https://tutors-sdk.github.io/tutors-mono-repo/llms.txt) | Every package in one line each, with a link to its page as markdown. Start here |
| `api/<package>/index.md` | One package: every exported name with its signature and what it is for |
| [`map.json`](https://tutors-sdk.github.io/tutors-mono-repo/map.json) | Every name with its import, signature, comment and source line, to search when the package is not known |
| [`llms-full.txt`](https://tutors-sdk.github.io/tutors-mono-repo/llms-full.txt) | Every package page in one file |

Every page is also markdown: change `.html` in its address to `.md`.

## What fills a page

Nothing on the site is written by hand, and there is no list to add a package to.

| On the site | Comes from |
|---|---|
| Which packages and names exist | Each `package.json`'s `exports`. A name nothing exports is not on the site |
| What a package is for | Its row in [ARCHITECTURE.md](../ARCHITECTURE.md#every-package) |
| What a name is for | The `/** ... */` comment above its export |
| What an entry point is for | A `/** ... @module */` comment at the top of its file |
| What a component is for | `<!-- @component ... -->` in its markup, and a `/** ... */` above each prop in its `Props` type |
| What an endpoint does | The `/** ... */` at the top of its `+server.ts`, or above its first handler |

So the way to improve a page is to improve the comment. A comment's first paragraph is what the package's page and
`map.json` show; the rest is on the name's own page. An `@internal` name is left out.

## Building it

```bash
pnpm --dir tools/docs-site install --frozen-lockfile   # once
pnpm docs:site                                         # writes tools/docs-site/dist
pnpm docs:site --serve                                 # or read it at http://localhost:5179/tutors-mono-repo/
```

[`tools/scripts/docs-site.ts`](../../tools/scripts/docs-site.ts) reads the workspace, components and routes;
[`tools/docs-site/api.mjs`](../../tools/docs-site/api.mjs) asks [TypeDoc](https://typedoc.org) for the exported names;
[VitePress](https://vitepress.dev) turns the markdown into the site. The [EARS dashboard](testing/EARS-METHODOLOGY.md)
is published beside it under `requirements/`.

TypeDoc does not run on TypeScript 7 yet. `tools/docs-site` therefore has its own lockfile, outside the workspace, with
TypeScript 6 in it, and nothing else may use that copy. Once TypeDoc supports TypeScript 7, take `typescript` there to
the workspace's version.

## Publishing

`.github/workflows/docs-site.yml` builds the site on a pull request that touches the code or the site, and fails on a
broken link or on an exported name with no page. A push to `main` builds it again and publishes it to GitHub Pages.

GitHub Pages is switched on once, by a maintainer: **Settings > Pages > Source: GitHub Actions**. Until then the
workflow passes with a notice and publishes nothing.
