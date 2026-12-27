# AGENTS.md

Instructions for coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository.
People follow the same rules; this file is the short form. Where it points to a document, that document is
the authority, and this file should change with it.

## Before you start

- **Issue first, then a pull request.** Open or link an issue that says what will change and why, then open a
  pull request from a `<type>/<short-description>` branch off `main` that says `Closes #<issue>`
  ([CONTRIBUTING.md](CONTRIBUTING.md#making-changes)).
- **Never push to `main`, a `release/**` branch or `release-please--branches--main--components--tutors`.** A push to either release
  branch starts `release-dispatch.yml` and can cut a release candidate ([docs/RELEASES.md](docs/RELEASES.md)).
  Do not create tags either.
- **One logical change per pull request.** Do not reformat, rename or upgrade things the task did not ask for.

## Where code goes

Product code lives in five areas under `src/`, and imports only from its own area or one to its left:

```
course ← platform ← services ← ui ← apps
```

- Put new code in the leftmost area that can hold it. Each area's README (`src/<area>/README.md`) lists its
  packages with their folder and package name, which differ.
- Apps never import each other. Another package is imported by its name (`@tutors/...`), never by a relative
  path into its source.
- `src/course/types` and `src/platform/identity` import nothing outside themselves; `src/course/rules` reads
  files only through its `FileSystemPort`; browser code never imports `@supabase/supabase-js` at runtime.
- A new package goes in its area's README, in the package tables of
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#every-package) and in a layer in
  `tools/config/.dependency-cruiser.cjs`; `tests/architecture/architecture-doc.test.ts` checks the tables.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#where-the-boundaries-are-enforced) explains every rule in plain words
and [Where to start](docs/ARCHITECTURE.md#where-to-start) names the folder for common tasks.
To find what already exists, read <https://tutors-sdk.github.io/tutors-mono-repo/llms.txt>: every package, linked to a
markdown page of its exported names and signatures ([docs/guides/API-SITE.md](docs/guides/API-SITE.md)). It is generated
from `main`; put a `/** ... */` comment on what you export, because that is its text there.
[docs/PORTS-AND-ADAPTERS.md](docs/PORTS-AND-ADAPTERS.md) is the proposed design for putting Supabase behind
ports on this layout; follow it for new seams, and do not assume a port it describes exists until it does.
`pnpm test:runway` fails on a broken boundary; `pnpm architecture-report` lists every violation.

## New behaviour needs an EARS Rule

A change that a student, lecturer, operator or the release harness can observe needs a `Rule:` in a feature file
under `tests/bdd/features`, written in EARS form with exactly one "shall", a `@rule-NNNN` id and an `@ears-*`
tag, and bound to steps in `tests/bdd/steps` that drive real product code. Refactors, dependency bumps, docs and
fixes that restore what an existing Rule already says need none.

- Write the Rule first and watch it fail (`pnpm test:bdd`), then implement. The
  [`ears-gherkin-dev`](.claude/skills/ears-gherkin-dev/SKILL.md) skill walks through the steps.
- **Take an id carefully.** `pnpm test:ears:audit --next-id` sees only `main`. Search open pull requests for
  `@rule-` and take the next id none of them uses.
- Ids are never reused: deleting a Rule adds its id to `tests/bdd/ears-retired-rule-ids.txt` in the same commit.
  Rewording keeps the id; a different requirement gets a new one.
- `pnpm test:ears:audit` must pass.

[docs/guides/testing/EARS-METHODOLOGY.md](docs/guides/testing/EARS-METHODOLOGY.md) is the full method.

## Before you open a pull request

Run these three; CI blocks on each and `main` is clean, so any error is yours:

```bash
pnpm lint      # errors fail CI; do not add warnings
pnpm test      # vitest: unit, BDD, component, contract and repository checks (needs kubectl or kustomize)
pnpm check     # svelte-check on the five web apps
```

Add the ones your change calls for: `pnpm test:ears:audit` for a Rule, `pnpm test:runway` for imports or a new
package, `pnpm api-report:check` (or `pnpm api-report` to rewrite) for a library's exports,
`pnpm check:generator-diff` for generator output, `pnpm check:env` for an environment variable,
`pnpm check:migrations` for a migration. [docs/guides/SCRIPTS.md](docs/guides/SCRIPTS.md) says what every root
script does; most are CI gates and release tooling you never run locally.

The pull request itself ([CONTRIBUTING.md](CONTRIBUTING.md#what-ci-checks-on-your-pull-request) and the
[template](.github/PULL_REQUEST_TEMPLATE.md)):

- **Title** is a Conventional Commit with its artefact hint: `fix(reader): raise nav contrast (axe, dom)`, or
  `(none)`. release-please reads it, and `feat`, `fix` and `!` choose the next version.
- **CHANGELOG.md** gets one line under its section's `### Unreleased`, ending with the hint and the PR number:
  `- Nav bar: contrast raised to 4.5:1 (axe, dom) (PR #301)`. Open the PR first to learn the number.
- **Coverage floors work both ways**: CI fails when coverage drops below a floor in
  `tests/suite-health/coverage-floors.json`, and when it sits 2 or more points above one. Raise the floor in the
  same PR.
- **Baselines only shrink**: fixing a finding listed in a `known-*.txt` or other baseline means deleting its line
  in the same PR.
- **A new library module needs a mutation floor** in `tests/mutation/nightly-mutation-floors.json`
  ([MUTATION-TESTING.md](docs/guides/testing/MUTATION-TESTING.md#when-to-run)).
- **The `tutors` program's version** in `src/apps/cli/npm/tutors/package.json` and `src/apps/cli/package.json`
  rises above npm's latest when a change touches code it compiles in, `src/course` included.

## Hazards

- `pnpm test:mutation:pr` runs Stryker in place, in the repository. A test that runs a CLI with `--fix` or
  `--out` must pass an explicit temporary folder, never the default `.`, or a mutant can rename the repository's
  own folders.
- Do not symlink `node_modules` into a git worktree: removing the worktree with `--force` follows the link and
  deletes workspace sources. Run `pnpm install` in the worktree instead.
- Do not edit generated files by hand: `reports/api` comes from `pnpm api-report`, the JSON schema from
  `pnpm generate:tutors-json-schema`.
- Never commit `.env` or secrets. `cp .env.example .env` gives anonymous mode, which needs no backend.
- A migration under `operate/supabase/migrations` is expand-only ([MIGRATIONS.md](docs/guides/MIGRATIONS.md)).

## Style

TypeScript for new code, Svelte 5 runes, Tailwind and Skeleton, and the design system in [docs/DESIGN.md](docs/DESIGN.md).
2 spaces, double quotes, 180 columns; format only the files you touch. No comments unless the reason is not
obvious from the code.
