# Guides

How Tutors is built, tested and released, and how it got here.

[SCRIPTS.md](SCRIPTS.md) lists every root `pnpm` script by family: what it does, when to run it and whether CI runs it.

[API-SITE.md](API-SITE.md) is about the generated map of the code at <https://tutors-sdk.github.io/tutors-mono-repo/>:
what fills a page, the files an AI agent reads, and how it is built and published.

## Testing

Everything about how we test lives in [testing/](testing).

| Guide | Read it to |
|---|---|
| [testing/TESTING-OVERVIEW.md](testing/TESTING-OVERVIEW.md) | See the test tiers on one page and where a new test belongs |
| [testing/TESTING.md](testing/TESTING.md) | Read the long form: every tier, what it protects and how it runs |
| [testing/EARS-METHODOLOGY.md](testing/EARS-METHODOLOGY.md) | Write a requirement as an EARS Rule and bind it to a test; `pnpm ears:dashboard` shows every Rule and the format on one page |
| [testing/MUTATION-TESTING.md](testing/MUTATION-TESTING.md) | Run the mutation suite and read a survivor |
| [testing/journey.md](testing/journey.md) | See how our testing grew from 27 tests, and the ideas worth keeping |
| [PERSONAS.md](PERSONAS.md) | Meet the three personas the BDD suite is written for |
| [specifications/](specifications/README.md) | Find scenarios that are written down but not executed |

The map from each `tests/` directory to its tier and runner is [../../tests/TESTING.md](../../tests/TESTING.md).

## Evolution

[evolution/](evolution) holds *Tutors · The (R)evolution*, a sourced deck on how the platform
changed from June 2026 on, with its charts and the scripts that measure them.

## Releasing and operating

| Guide | Read it to |
|---|---|
| [Release-Strategy.md](Release-Strategy.md) | Cut, harden and ship a release through a release candidate |
| [../RELEASES.md](../RELEASES.md) | The release-please path from main to production: the release pull request, its candidate, and what merging it starts |
| [MIGRATIONS.md](MIGRATIONS.md) | Write a schema change a rolling release can survive |

## Features

| Guide | Read it to |
|---|---|
| [RBAC.md](RBAC.md) | Set up educator roles and content locking with `enrollment.yaml` |
| [WHITEBOARD.md](WHITEBOARD.md) | Embed and use collaborative whiteboards |

## Architecture

[../ARCHITECTURE.md](../ARCHITECTURE.md) is the reference for the layout: the areas under `src/`, every
package, how data flows and where each boundary is enforced. These guides go deeper on one seam each.

| Guide | Read it to |
|---|---|
| [../COURSE-PAGE-WALKTHROUGH.md](../COURSE-PAGE-WALKTHROUGH.md) | Follow one course page from URL to screen, file by file |
| [SERVER-WRITES.md](SERVER-WRITES.md) | See how student data goes through the reader's server routes, and who may call each one |
| [identity-rollout.md](identity-rollout.md) | Configure sign-in with Better Auth, and roll it out or back |
| [SHARED-TYPES.md](SHARED-TYPES.md) | Use `@tutors/tutors-types`, and see the plan for moving existing code onto it |
