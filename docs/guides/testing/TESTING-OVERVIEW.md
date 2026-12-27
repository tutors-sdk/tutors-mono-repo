# Testing Overview

What each tier owns, how to run it, and what blocks a release. The long form is
[TESTING.md](./TESTING.md). The map from `tests/<dir>` to tier and runner is
[../tests/TESTING.md](../../../tests/TESTING.md).

Two rules hold everywhere:

- **One owning tier per failure class.** If no tier owns a class of bug, it ships.
- **No tier without a negative fixture.** A check nobody has watched fail is not a check.

## Tiers

Letters follow the Testing Runway. "In repo" means both the tests and the CI job exist
today. There are no git hooks in this repository, so nothing runs at commit time; the
first gate is the pull request.

| Tier | Failure class it owns | Status | Where it runs |
|---|---|---|---|
| **A** | Structure — layer violations, package cycles, app-to-app imports, JSR/Node manifest drift, unused files, exports and dependencies | In repo | PR: `build-and-test` (`pnpm check:knip`, then `vitest`) |
| **B** | Logic — unit behaviour of the JSR and Svelte packages, invariants over any course or calendar, timezone dependence | In repo | PR: `build-and-test` (`vitest run --coverage`, `pnpm check:coverage-floors`, `pnpm test:fuzz`). Nightly: `timezone-matrix` |
| **C** | Generated output — an unintended change in the course JSON, zip or site a generator produces | In repo | PR: `generator-diff`, only when the PR touches a generator. Nightly: `generator-corpus` |
| **D** | Requirements — Gherkin features with EARS tags, bound to product code | In repo | PR: `build-and-test` (part of `vitest run`). `Rule:` blocks and the audit: [#214](https://github.com/tutors-sdk/tutors-mono-repo/issues/214) |
| **F** | Authorisation — who may call what | In repo | PR: `build-and-test` (the matrix lists every route). Nightly: `e2e-stack-nightly` (`--project=signed-in`, every route as every role) |
| **G** | User journeys — the whole system through a real browser, against built images, anonymous and signed in, with injected faults | In repo | Nightly: `e2e-stack-nightly` (chromium, webkit, firefox, mobile, and the `signed-in` project). Not a PR check |
| **H** | Message contracts — the realtime and broadcast protocols as a versioned contract | In repo | PR: `build-and-test` (`vitest`) |
| **I** | Data — migrations applied to a real Postgres, rows kept, the code's tables and functions present | In repo | PR: `build-and-test` (`vitest`, PGlite) |
| **J** | Platform — kustomize overlays, restricted-SCC policy, arbitrary UID, read-only root, env-var completeness | In repo | PR: `platform-conformance`, `container-smoke`, `container-smoke-fixtures`, and `vitest` |
| **K** | Observability — log schema, request-id correlation, hook order, metrics an alert queries | In repo | PR: `build-and-test` (`vitest`) and `container-smoke` |
| **L** | Performance and capacity — client bundle ceilings, Lighthouse floors, latency, memory growth | In repo | PR: `bundle-budgets`. Nightly: `lighthouse`, `load` |
| **M** | Security — response headers, cookie flags, CSRF, the mutating-route inventory, dependency advisories | In repo | PR: `dependency-audit`, `container-smoke` (`--app`), and `vitest` |
| **N** | Completeness — translations, theme tokens, icon libraries, dead links and anchors in tracked Markdown, app READMEs | In repo | PR: `build-and-test` (`vitest`) |
| **O** | Suite health — `.only`, undated skips, assertionless tests, files no runner collects, per-file time budgets | In repo | PR: `build-and-test` (`vitest`). Nightly: `suite-health` (no retries, budgets) |

The letters skip E: nothing in this repository claims it.

Three tiers predate the runway letters and still carry weight:

| Tier | Owns | Where it runs |
|---|---|---|
| Contract / API surface | Public exports of the three JSR packages, Supabase row and RPC shapes, realtime message shapes, generated course JSON | PR: `pnpm api-report:check` in `build-and-test`. Nightly: `contract-snapshots`. RC: Gate 2b |
| Mutation | Whether the tests actually detect a change: the twelve targeted model, time and gen modules at 90%, and every library module at its own floor | Nightly `mutation` job, then `pnpm check:mutation-floors` per module (Rules 0113, 0114); nightly `mutation-nightly` over every library module against its own floors (Rules 0116 to 0119); locally `pnpm test:mutation` and `pnpm test:mutation:nightly` |
| Release artifact | The CLI's output for the reference course against the last published CLI | `release-testing.yml` Gates 6a–6c, run by hand on the release pull request |

## Commands

Every command below exists in the root `package.json`; [../SCRIPTS.md](../SCRIPTS.md) lists all of them by family.

| Command | What it runs |
|---|---|
| `pnpm lint` | oxlint over the repo (core and TypeScript rules), then ESLint for the Svelte rules; neither loads the `typescript` package. oxlint is type-aware (`options.typeAware` in `.oxlintrc.json`, checked by `oxlint-tsgolint` on TypeScript 7): an unawaited promise, an `await` of something that is not one, a sort with no comparator and an object printed as `[object Object]` are errors in `.ts` files. It reads each folder's `tsconfig.json` and cannot run a content mapper, so the Svelte mapper lives in each app's `tsconfig.check.json`, which svelte-check reads |
| `pnpm typecheck` | `tsc -b` over the projects the root `tsconfig.json` references: `tools/scripts/`, the libraries and the `tutors` program under `src/` (`src/tsconfig.json`) and `tests/` (`tests/tsconfig.json`). The tests project reads each app's generated route types, so run `svelte-kit sync` in the apps first (`pnpm check` does). `pnpm check` runs svelte-check over every web app's `.ts` and `.svelte` files; both use the one TypeScript the repository installs, 7.1 (#764) |
| `pnpm test` | `vitest run` — everything under `tests/` except `e2e`, `e2e-stack`, `release` and `fuzz` |
| `pnpm test:coverage` | The same run with v8 coverage over every source file, against the floors in `tests/suite-health/coverage-floors.json` |
| `pnpm test:bdd` | The executable features: `tests/bdd/steps/` bound to `tests/bdd/features/` |
| `pnpm test:contract` | `tests/contract/` — API surface snapshots and Zod shape checks |
| `pnpm test:fuzz` | The property suites, on the threads pool (`tools/config/vitest.config.fuzz.ts`) |
| `pnpm test:tz` | Unit and property suites under UTC, Europe/Dublin and Pacific/Auckland |
| `pnpm test:runway` | The repo-level suites: architecture, suite-health, completeness, observability, conformance, security, performance |
| `pnpm test:mutation` | Stryker over the twelve targeted modules (break at 90%), then `pnpm check:mutation-floors` |
| `pnpm test:mutation:nightly` | Stryker over every library source file against the unit, BDD and contract suites, in place (`tools/config/stryker.nightly.config.json`) |
| `pnpm test:e2e` | The three per-app Playwright configs in sequence, each against `vite dev` |
| `pnpm test:e2e:reader` | The reader's UI contract plus signed-session browser regressions. Uses isolated OAuth fixtures; runs on PRs targeting `main` in Chromium |
| `pnpm test:e2e:catalogue` / `:live` | One app's smoke config. Local only |
| `pnpm e2e:stack:fixture` | Builds the fixture course |
| `pnpm e2e:stack:up` / `:down` | The tier G compose stack |
| `pnpm test:e2e:stack` | The journeys against the running stack |
| `pnpm test:e2e:stack:ratchet` | Fails on stale lines in the journey baselines |
| `pnpm api-report` / `api-report:check` | Regenerate / verify `reports/api/*.api.md` |
| `pnpm architecture-report` | Every dependency-cruiser violation, baselined ones included |
| `pnpm check:knip` | Unused files, exports and dependencies |
| `pnpm check:audit` | `pnpm audit` against `tests/security/audit-allowlist.json` |
| `pnpm check:bundle` | Per-app client bundle ceilings |
| `pnpm check:server` | Built server: no CommonJS globals in the ES module bundle, no 5xx from `node build/index.js` with authentication enabled |
| `pnpm check:lighthouse` | Lighthouse floors on three reader pages |
| `pnpm check:load` | k6 load or soak against a built image |
| `pnpm check:k8s` | Render every overlay and apply the manifest policies |
| `pnpm check:container` | Smoke a built image: UID, read-only root, healthz, metrics, logs, headers |
| `pnpm check:test-time` | Per-file time budgets from a Vitest JSON report |
| `pnpm check:generator-diff` | Generator differential against a base ref, or the nightly corpus |
| `pnpm check:all` | `check`, `test`, `test:contract`, `build`, in that order |

Before opening a PR the expected local run is `pnpm lint` and `pnpm test`; see
[../CONTRIBUTING.md](../../../CONTRIBUTING.md).

## Where does my new test go

| What you are protecting | Put it in | Tier |
|---|---|---|
| A pure function in a JSR or Svelte package | `tests/unit/<area>/` | B |
| A property that must hold for any course or calendar | `tests/fuzz/`, with the arbitrary in `tests/support/arbitraries/` | B |
| A Supabase row, RPC or realtime message shape | `tests/contract/` | Contract |
| A public export of a JSR package | `pnpm api-report`, then update the contract snapshot | Contract |
| Something a user does in a browser | `tests/e2e-stack/journeys/` | G |
| A difference in generated course output | `tests/generator/corpus/`, claimed in `tests/generator/claims.yaml` | C |
| A rule about the repository — config, manifests, docs, logs, headers | A pure function in `tools/scripts/checks/`, a suite in `tests/<area>/` with negative fixtures | A, J, K, M, N, O |
| A ceiling or floor — bundle size, Lighthouse, latency | The JSON beside the suite in `tests/performance/` | L |
| Something a student sees or does in the reader | A `@ui` Rule in `tests/bdd/features/ui/`, proved by a Playwright test in `src/apps/reader/tests/e2e/` | UI contract |

New repo-level checks are written as a pure function plus a suite that runs it against a
deliberately broken fixture first, then against the real repo.

## Ratchets, baselines and quarantine

Checks that found problems on day one hold them in a baseline text file beside the suite.
The rule is the same for all of them:

- A problem that is not in the baseline fails the build.
- A baseline line that no longer occurs also fails the build.
- Fixing something therefore means deleting its line. Baselines may only shrink.

| Baseline | Holds |
|---|---|
| `tests/architecture/known-violations.txt` | Dependency-cruiser violations |
| `tests/architecture/known-knip.txt` | Unused files, exports and dependencies |
| `tests/completeness/known-gaps.txt` | Translations, themes, icons, docs, READMEs |
| `tests/suite-health/known-findings.txt` | Skips, assertionless tests, uncollected files |
| `tests/security/known-response-gaps.txt` | Missing headers and 5xx answers per app |
| `tests/fuzz/known-timezone-failures.txt` | Tests that fail outside UTC |
| `tests/e2e-stack/a11y-known-violations.txt` | Serious and critical axe findings per page |
| `tests/e2e-stack/reduced-motion-known.txt` | Elements that still animate under reduced motion |

A test may be skipped without a baseline entry if the line above it names an issue and an
expiry date. After that date the skip fails again:

```ts
// quarantine: #123 until 2026-10-01
it.skip("flaky in webkit", () => { ... });
```

## The gate

`ci.yml` ends in one job, **`CI success`**, which needs `build-and-test`,
`platform-conformance`, `container-smoke`, `container-smoke-fixtures`, `dependency-audit`,
`bundle-budgets`, `generator-diff`, `validate-corpus`, `ears-audit`, `ui-contract`, `mutation-pr`, `static-reader`, the generator, tutors program and tutors-from-npm jobs on each platform (the tutors program's macOS job runs on `main` only, not on pull requests).
It treats a skipped or cancelled job as a failure. It is the one required status check in the
ruleset on `main` (with one approving review), so adding a job to its `needs` extends the gate
without touching repository settings. [CONTRIBUTING.md](../../../CONTRIBUTING.md#what-ci-checks-on-your-pull-request)
lists each job with the command that runs it locally.

## What blocks a release

Only what CI enforces today.

| Stage | Blocks on |
|---|---|
| PR to `main` | `CI success`. That includes coverage below a floor in `tests/suite-health/coverage-floors.json` or 2+ points above one (`pnpm check:coverage-floors`, Rules 0111 and 0112), a new baseline entry, a stale baseline line, an unclaimed generator difference, a bundle over its ceiling, and a new dependency advisory the PR introduces. The tier G journeys run nightly, not on the PR |
| Release pull request | `CI success`, like any PR, and the release candidate's harness verdict. `release-testing.yml`, run by hand, blocks on artifact regression and smoke tests and only warns on the performance benchmark |
| Nightly | Nothing. A red nightly is a bug to chase, not a merge block |

Type checking **is** a blocker: the four `check` steps in `build-and-test` (`svelte-check` on the
reader, catalogue, live and time apps) fail the job on any type error. `pnpm check` runs the same four locally.
