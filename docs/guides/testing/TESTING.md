# Testing Guide

The long form. [TESTING-OVERVIEW.md](./TESTING-OVERVIEW.md) is the one-page entry point and
[../tests/TESTING.md](../../../tests/TESTING.md) maps each `tests/` directory to a tier, a runner
and a command. This document explains, per tier, what it protects, where its code lives, how
to run it on a laptop, how it proves it can fail, and which baseline it ratchets.

Two rules shape everything here. Every failure class has exactly one owning tier, and no
check is trusted until it has been watched failing against a deliberately broken fixture.
Where a tier's suite has a `negative fixtures` block, that is what it is for.

## Running it locally

```bash
pnpm install
pnpm lint
pnpm test                 # vitest run: everything under tests/ except e2e, e2e-stack, release, fuzz
pnpm test:fuzz            # the property suites, threads pool
pnpm test:runway          # only the repo-level suites
pnpm exec vitest          # watch mode
pnpm exec vitest run tests/unit/utils/i18n.test.ts
pnpm exec vitest run -t "median"
```

`pnpm test` needs no services: `tests/support/no-network.ts` is a setup file for both the
root and fuzz configs, and any `fetch`, `http(s)`, `net` or `tls` connection to anything but
loopback throws. A test that genuinely needs the network calls `allowNetwork("reason")` or is
listed with a reason in `NETWORK_ALLOWED_FILES`.

### Windows and Git Bash

| Symptom | Cause and fix |
|---|---|
| `TZ=Europe/Dublin pnpm test` appears to pass but tests the host zone | MSYS drops or rewrites `TZ` before Node sees it. Use `pnpm test:tz`, which spawns Vitest with both `TZ` and `TZ_MATRIX_ZONE` and asserts in the suite that the zone really applied |
| `pnpm api-report:check` reports all three reports as fully rewritten | Git checked `reports/api/*.api.md` out with CRLF and the generator writes LF, so every line differs. CI on Linux is unaffected. Judge the real diff there, or compare with `git diff --ignore-cr-at-eol` after `pnpm api-report` |
| `pnpm check:load` and the other Docker checks | Docker Desktop maps volume ownership, so the k6 `--user` flag the Linux runner needs is skipped on Windows. Keep other compose stacks off ports 3000–3003 and 8080 before starting the e2e stack |
| `pnpm check:k8s`, `pnpm check:container`, `pnpm test:e2e:stack` | Need Docker (and `kustomize` via the script) running. They are CI jobs, not part of the expected local run |

### `pnpm check` at the root

The root `check` script type-checks all five apps
(`pnpm --filter tutors-reader --filter tutors-catalogue --filter tutors-live --filter tutors-time --filter tutors-validator check`).
`ci.yml` runs it one app per step.

## Tier A — structure

**Protects** the layering in [../ARCHITECTURE.md](../../ARCHITECTURE.md): nothing imports up a
layer, apps do not import each other, no relative import crosses a workspace, no cycle spans
packages, and no file, export or dependency is dead. Violations that predate a rule are baselined rather than fixed at once
(`tests/architecture/known-violations.txt`, `known-knip.txt`); each
baseline may only shrink, and the suite fails on any entry that no longer occurs.

**Lives in** `tools/config/.dependency-cruiser.cjs` (layers and rules), `tools/config/knip.json`,
`tools/scripts/checks/architecture.ts`, `tools/scripts/checks/knip.ts`,
and the suites in `tests/architecture/`.

```bash
pnpm exec vitest run tests/architecture
pnpm check:knip
pnpm architecture-report      # every violation, baselined ones included
```

**Proves it can fail** against `tests/architecture/fixtures/workspace/`, a miniature repo whose
files deliberately reach up a layer, import another app, use a cross-workspace relative import
and form a cycle; the knip suite feeds it output with no JSON
report at all.

**Baselines** `known-violations.txt`, `known-knip.txt`.

## Tier B — logic and properties

**Protects** the behaviour of the JSR packages (`model`, `gen`, `time`) and the Svelte packages
at the function level, plus the invariants that must hold for *any* course or calendar, in any
timezone.

**Lives in** `tests/unit/**` (62 files, grouped by package), `tests/fuzz/**`,
`tests/support/arbitraries/course-tree.ts` (the shared course arbitrary: generator-shaped JSON
with `{{COURSEURL}}` routes, nested composites, lab steps, Unicode and hidden learning objects),
`vitest.config.ts` and `tools/config/vitest.config.fuzz.ts`.

```bash
pnpm exec vitest run tests/unit
pnpm test:fuzz
FUZZ_RUNS=1000 pnpm test:fuzz                          # what RC validation runs
FUZZ_SEED=20260916 FUZZ_PATH=3:2:0 pnpm test:fuzz      # replay a reported failure
pnpm test:tz                                           # UTC, Europe/Dublin, Pacific/Auckland
pnpm test:tz -- tests/unit/time                        # restrict the unit part
```

Fuzz has its own config because fast-check v4 property generation crashes Vitest's default
fork workers ([#8](https://github.com/tutors-sdk/tutors-mono-repo/issues/8)); the fuzz config
forces the threads pool, disables file parallelism and raises the timeout to 60 s. Properties
run against the real package code, never a copy, and each property is a factory over the
implementation it checks.

**Proves it can fail** by running the same property against a deliberately broken wrapper and
asserting that fast-check reports a replayable seed and path.

**Baselines** `tests/fuzz/known-timezone-failures.txt`.

**Coverage** is enforced by `pnpm test:coverage` (and `vitest run --coverage` in CI) against the
thresholds in `vitest.config.ts`. `coverage.include` names every TypeScript source under
`packages/` and `src/apps/*/src`, so a module no test imports counts as 0% rather than dropping out
of the denominator (Rule 0110). The floors live in `tests/suite-health/coverage-floors.json`:
statements 58, branches 51, functions 58, lines 58 overall, and one set for each of seven packages
(`src/course/model/src/**` and so on). Vitest fails a run below a floor (Rule 0111), and CI's
`pnpm check:coverage-floors` also fails once coverage sits 2 points or more above one (Rule
0112), so raise the floor in the commit that raises the coverage: `pnpm check:coverage-floors
--update` rewrites the file, and it never lowers a floor.
Because the denominator is the whole repo, run coverage over the whole suite: `vitest run
--coverage <one directory>` fails the global floor.

## Tier C — generated output

**Protects** the generator. Any change in what `src/course/generator` produces for a fixed corpus
must be claimed, so silent changes to course JSON, zips or the rendered site cannot ship.

**Lives in** `tools/scripts/checks/generator-diff.ts`, `tools/scripts/checks/generator-compare.ts`,
`tests/generator/corpus/synthetic-course/` (one course covering typical topics, panels, media,
empty and hidden units, Unicode filenames), `tests/generator/corpus.yaml` (the pinned public
courses used nightly), `tests/generator/claims.yaml` and `tests/generator/generator-compare.test.ts`.

```bash
pnpm exec vitest run tests/generator
pnpm check:generator-diff --plant                    # self-test: a planted one-character change
pnpm check:generator-diff --base origin/main
pnpm check:generator-diff --base origin/main --approve-broad
```

Output is normalised before comparison — zip timestamps and compression, JSON key order, the
checkout path, line endings — and every mask carries a reason. Differences are reported as
hunks addressed by id, so inserting one learning object is one hunk rather than a cascade.
Each hunk must match a claim in `claims.yaml`; a claim broad enough to hide unrelated change
needs the `approve-broad-claim` label on the PR.

**Proves it can fail** with the planted template change (`--plant`), which CI runs as a step
before the real comparison.

## Tier F — authorisation matrix

**Protects** who may call what: every server endpoint the apps declare, asked as an anonymous caller, a signed-in
student, an enrolled student, a course educator and a metrics operator, answers the status
`tests/e2e-stack/authorisation/matrix.json` commits to. The roles sign in through the release harness's identity
stub, against the built images, in the E2E stack's `signed-in` project (Rule 0621). A `+server` endpoint or form
action with no row in the matrix fails `vitest` (Rule 0622), so a new route says who may call it before it ships.

**Lives in** `tools/scripts/checks/authorisation.ts`, `tests/e2e-stack/authorisation/`,
`tests/e2e-stack/journeys/authorisation.journey.spec.ts`, and the steps in
`tests/bdd/steps/developer/authorisation-matrix.steps.ts`.

**Proves it can fail** with negative fixtures for a route missing from the matrix, a stale entry, a role with no
expected status, a cell answering something the matrix does not expect, and a known gap that no longer occurs.

**Baselines** `tests/e2e-stack/authorisation/known-gaps.txt` (shrink-only). It is empty: the one gap it held, the time
app's unauthenticated `POST /api/sync`, went when the Moodle sync moved to the reader behind the educator check
(Rules 0633-0634). The matrix holds both reader routes from that work, the content locks and the Moodle sync.

## Tier G — user journeys against built images

**Protects** the journeys a person actually walks, in a real browser, against the **built
container images** — not `vite dev` — with a fixture course server so GitHub and Netlify are
not dependencies. It also owns the axe and reduced-motion audits at every page of every journey.

**Lives in** `tools/config/playwright.e2e-stack.config.ts` and `tests/e2e-stack/`. Read
[../tests/e2e-stack/README.md](../../../tests/e2e-stack/README.md) for the compose services, the
fixture course, the port and URL overrides and the file-by-file map; it is not repeated here.

```bash
pnpm e2e:stack:fixture
docker compose build reader catalogue live           # root compose.yaml tags them quay.io/tutors-sdk/tutors-<app>:local
pnpm e2e:stack:up
pnpm test:e2e:stack --project=chromium --project=webkit
pnpm test:e2e:stack:ratchet
pnpm e2e:stack:down
```

Journeys select by role and accessible name only, and never retry: a journey that needs a retry
is a finding. They run nightly (`e2e-stack-nightly` in `nightly.yml`) on chromium, webkit, firefox and mobile, not on pull requests.

**Signed in, and when a dependency fails.** The `signed-in` project runs the reader, Live and time apps with
authentication on, against the release harness's identity stub (GitHub) and persistence stub (Supabase), and holds
the release harness's Rule journeys to `@journey` Rules every night: sign-in, lab steps recorded, a private
course turning a student away, preferences surviving a reload, a quiz, a lecturer's lock (saved through the
reader's educator check), presence and sentiment, Tutors Live, a talk and a notebook, the calendar and the course for
LLMs, the time dashboard's medians and lab views, a whiteboard stroke saved, and a lecturer syncing Moodle from
Educator Control (`tests/bdd/features/journeys/signed-in.feature`). Each journey's size and time are in
[the E2E stack README](../../../tests/e2e-stack/README.md#journey-sizes). The resilience journeys
(`resilience.feature`, Rules 0614-0617) inject a fault where production meets it and hold the outcome to a time
bound: a course host that never answers shows Course Unavailable within 25 seconds, the reader still shows a lab
while the data API answers 503 or never answers, `/healthz` answers "degraded" inside the readiness probe's 3
seconds while the data API hangs, and GitHub failing the token exchange leaves the student on the sign-in page with
a message. A `@journey` Rule is bound by `pnpm test:ears:audit` to the test with its scenario's title, as `@ui`
Rules are.

```bash
pnpm test:e2e:stack --project=signed-in   # NO_PROXY=$NO_PROXY,.e2e.test behind a proxy
```

**Proves it can fail** with `tests/e2e-stack/journeys/negative.journey.spec.ts`, a set of
`test.fail()` journeys that both demonstrate a journey can fail and pin known product bugs. The resilience
journeys failed against images built before their fixes: the stalled course host never resolved, `/healthz` took
longer than 10 seconds, and the sign-in page said nothing.

**Baselines** `a11y-known-violations.txt` and `reduced-motion-known.txt`, keyed
`<project> | <page> :: <finding>`, checked for stale lines by `pnpm test:e2e:stack:ratchet`.

## Tier H — realtime message contracts

**Protects** the messages Tutors sends through the Realtime broker, so a reader, Tutors Live and a whiteboard on
different releases still understand each other. `tests/contract/messages/contracts.ts` gives each message (lo-event,
the whiteboard's scene-update and cursor-update, and what a whiteboard editor tracks in presence) a version, and:

- the real producers' payloads parse under the current version with no undeclared field, and have the fields of the
  recording for that version (Rule 0623): the reader's presence service and `/api/live/activity` route through the
  BDD connect support, the whiteboard editor's own script through `tests/bdd/support/whiteboard-editor.ts`;
- the shape of each schema equals the committed `versions/<name>.v<N>.json`, so a change to a shape is a new version
  with its own recording, not an edit (Rule 0624);
- the consumers read the recording of every version a contract still `accepts`, and the reader's server refuses each
  negative fixture with 400 (Rule 0625).

**Lives in** `tests/contract/messages/` and `tests/bdd/steps/developer/message-contracts.steps.ts`. Refresh the
recordings with `UPDATE_MESSAGE_CONTRACTS=1 pnpm exec vitest run tests/bdd/steps/developer/message-contracts.steps.ts`
and read the diff.

**Proves it can fail** with a field added under an unchanged version, and `negative/` payloads for every message.

## Tier I — data and migrations

**Protects** the database a release migrates. `tools/scripts/checks/migrations.ts` reads the SQL; this runs it. Every migration
in `operate/supabase/migrations` is applied in name order to PGlite (Postgres in process, so it runs in `vitest` with no
Docker) holding `tests/data/schema/supabase-baseline.sql` and `supabase-legacy-tables.sql`, the release harness's
migration-mode fixtures (Rule 0626). The baseline doubles as the inventory of what the schema needs from Supabase.
Every table the code names in `.from()` and every function it calls with `.rpc()`, with the argument names
PostgREST matches, must exist in the migrated schema (Rule 0627). Each migration is applied to a database holding the
rows in `tests/data/schema/seed.sql`, which must keep every row, with the same values, in the columns it had
(Rule 0628).

**Lives in** `tools/scripts/checks/data-schema.ts`, `tests/data/schema/` and
`tests/bdd/steps/developer/data-migrations.steps.ts`. The release harness still rehearses a release's migrations
against the deployed version's (`--mode migration`).

**Proves it can fail** with a migration indexing a table nothing creates, a call with a renamed argument, a table no
migration creates, and a migration that rewrites stored rows.

**Baselines** `tests/data/schema/known-gaps.txt` (shrink-only): five tables and two functions the code uses that no
migration creates (the schema predates `operate/supabase/migrations`, and the content locks and whiteboard scenes are
created by SQL under `src/platform/rbac/sql`).

## Tier J — platform conformance

**Protects** the deployable: every kustomize overlay renders, validates against the Kubernetes
schemas and satisfies the restricted-SCC policies; each overlay's image tag equals the root
`package.json` version; the image runs under an arbitrary UID with a read-only root filesystem
and only the values in `.env.example`; and every env var the code reads is documented in both
`.env.example` and the manifests.

**Lives in** `tools/scripts/checks/conformance.ts`, `tools/scripts/checks/k8s-conformance.ts`,
`tools/scripts/checks/container-smoke.ts`, `tests/conformance/`, `operate/deploy/k8s`.

```bash
pnpm exec vitest run tests/conformance
pnpm check:k8s                     # render overlays, apply policies
pnpm check:k8s --out rendered      # also write manifests for kubeconform
docker build --build-arg APP_NAME=reader -t quay.io/tutors-sdk/tutors-reader:local .
pnpm check:container --image quay.io/tutors-sdk/tutors-reader:local
```

**Proves it can fail** with `tests/conformance/fixtures/faulty-image` — `FIXTURE_FAULT=readonly`
writes to its root filesystem and `FIXTURE_FAULT=uid` insists on UID 1001, both run through
`--expect-fail` in CI — and `tests/conformance/fixtures/invalid-manifest.yaml`, which kubeconform
must reject.

## Tier K — observability contracts

**Protects** the ability to debug production: every log line matches the schema, every line of a
failed request carries the caller's request id, exactly one error line carries a stack, each app's
hooks put the request logger first, and every metric a provisioned Grafana alert queries exists in
`/metrics`. It also pins the two contracts the release harness diffs against
([operate/deploy/README.md](../../../operate/deploy/README.md), "Log contract" and "Metrics contract"): every container
line is JSON that starts with the core keys in order and carries exactly its `event` kind's
fields, a request's lines share the one `x-request-id` the response returns, and `/metrics`
exports exactly the pinned app-level series with everything else under `process_` or `nodejs_`.

**Lives in** `tools/scripts/checks/observability.ts`, `tests/observability/observability-contracts.test.ts`,
`tests/unit/utils/logger-contract.test.ts`, `operate/observability/`, and the logger in
`src/platform/logger` (`contract.ts` holds the contract as data).

```bash
pnpm exec vitest run tests/observability
pnpm check:container --image quay.io/tutors-sdk/tutors-reader:local     # the same contract against the image
```

**Proves it can fail** with negative fixtures for a bad level, a completion line missing its
request id, a non-JSON line, a load that throws inside a 200 `__data.json` response, an
uncorrelated line, a silently swallowed failure, a double-logged failure, a logger that is not
first, a bare `handleError`, and a renamed metric — which must name the alert it broke. The
contracts add: a missing or reordered core key, an unknown `event`, a drifting field set, a wrong
type, a response without the header or with a changed id, an unprefixed series, an unpinned
app-level series, a per-process label and a raw path used as a route label.

## Tier L — performance and capacity

**Protects** four ceilings: per-app client bundle size, Lighthouse floors on three reader pages,
request latency and error rate under load, and memory growth over a soak.

**Lives in** `tools/scripts/checks/bundle-budget.ts`, `tools/scripts/checks/lighthouse.ts`,
`tools/scripts/checks/load-test.ts`, `tools/scripts/checks/lib/stats.ts`, `tests/performance/` (with
`bundle-budgets.json`, `lighthouse.json`, the k6 scripts under `k6/` and an isolated Lighthouse
runner under `lighthouse/`). See [../tests/performance/README.md](../../../tests/performance/README.md)
for how samples become baselines.

```bash
pnpm exec vitest run tests/performance
SVELTEKIT_ADAPTER=node pnpm --filter "tutors-reader..." build && pnpm check:bundle
pnpm check:load --image quay.io/tutors-sdk/tutors-reader:ci --rate 50 --duration 3m --runs 3
pnpm check:load --image quay.io/tutors-sdk/tutors-reader:ci --script reader-soak.js --rate 5 --duration 45m
pnpm check:lighthouse --image quay.io/tutors-sdk/tutors-reader:ci
```

Timings are never compared run to run: medians of repeated runs are compared against a noise
band derived from a scaled median absolute deviation, so one slow run on a busy runner is not a
regression. k6 runs as the runner's own uid because the temporary output directory is created
0700; Docker Desktop maps ownership, so Windows needs nothing.

**Proves it can fail** with negative fixtures for a chunk over the largest-chunk ceiling, totals
over their ceilings, an app with no budget, a median score below its floor, a Lighthouse runtime
error, steady memory growth after warm-up, a soak whose late p95 doubled, and a 30% slower
candidate; CI also runs `pnpm check:load --env P95_MS=0 --expect-fail` to prove the k6 thresholds
bite.

## Tier M — security contracts

**Protects** the response and request surface: the header contract per app, cookie flags, the
SvelteKit cross-site form check, an inventory of every mutating route with who may call it, and
dependency advisories.

**Lives in** `tools/scripts/checks/security.ts`, `tools/scripts/checks/dependency-audit.ts`,
`tests/security/` (`header-contract.json`, `mutating-routes.txt`, `audit-allowlist.json`).

```bash
pnpm exec vitest run tests/security
pnpm check:audit                       # every advisory must be fixed or allow-listed
pnpm check:audit --base-dir base       # PR mode: only advisories this branch adds
pnpm check:container --image quay.io/tutors-sdk/tutors-reader:local --app reader   # headers, cookies, CSRF
```

A new `POST`/`PUT`/`PATCH`/`DELETE` endpoint or form action fails the suite until it is listed in
`mutating-routes.txt` with its callers. Authorisation itself, whether the right person may call
it, is tier F below.

**Proves it can fail** with negative fixtures for a dropped CSP, a weakened frame policy, a short
HSTS, each missing cookie flag, `SameSite=None` without `Secure`, a disabled origin check, an
unlisted route, a stale inventory entry and a malformed audit allowance; CI also smokes an image
with no security headers through `--expect-fail`.

**Baselines** `known-response-gaps.txt`.

## Tier N — completeness

**Protects** the things that are individually small and collectively fatal: translations (missing,
orphan, blank, unknown `t("key")`, undeclared locale), theme base tokens and themes offered but
never loaded, icon libraries missing an icon the base library defines, dead relative links and
dead anchors in tracked Markdown, and app READMEs that disagree with their `@tutors/*` dependencies.

**Lives in** `tools/scripts/checks/completeness.ts` and `tests/completeness/`.

```bash
pnpm exec vitest run tests/completeness
```

This is the tier that fails when documentation rots, so run it after editing any Markdown.

**Proves it can fail** with fixture trees containing each of those faults, including duplicate
GitHub anchors.

**Baselines** `known-gaps.txt`.

## Tier O — suite health

**Protects** the suite itself: no `.only`, no skip/todo/fixme without a dated quarantine, no test
without an assertion, no `.feature` file that nothing binds, no step a Gherkin parser would
drop or scenario the binder would skip, no test file that no Vitest or
Playwright config collects, and no file over its wall-clock budget.

**Lives in** `tools/scripts/checks/suite-health.ts`, `tools/scripts/checks/test-time-budget.ts`,
`tests/suite-health/` (`time-budgets.json`, fixture roots for the runner and feature scans).

```bash
pnpm exec vitest run tests/suite-health
pnpm exec vitest run --retry=0 --reporter=json --outputFile=reports/vitest-nightly.json
pnpm check:test-time reports/vitest-nightly.json
```

Quarantine syntax, checked by regex:

```ts
// quarantine: #123 until 2026-10-01
it.skip("flaky in webkit", () => { ... });
```

A malformed or expired quarantine is a failure. The nightly run uses `--retry=0` because a test
that only passes on retry is a flake, and PR retries hide it.

**Baselines** `known-findings.txt`.

## Contract and API surface

Two different mechanisms, and changing a JSR package's exports means updating **both**.

| Artefact | Generated by | Checked by |
|---|---|---|
| `reports/api/tutors-model-lib.api.md`, `reports/api/tutors-gen-lib.api.md`, `reports/api/tutors-time-lib.api.md` | `pnpm api-report` (`tools/scripts/api-surface.ts`) | `pnpm api-report:check`, a step in the PR `build-and-test` job |
| `tests/contract/__snapshots__/{model,gen,time}-lib-api.test.ts.snap` | `pnpm test:contract -u` | `pnpm test:contract`, also the nightly `contract-snapshots` job |

On 17 September a PR added an export, regenerated the snapshot and not the report; `main` went
red on `api-report:check` until the report was regenerated. If you touch the public surface of
`model`, `gen` or `time`, run both and commit both.

The rest of `tests/contract/` is Zod schemas for the external shapes the apps depend on — six
Supabase tables, two RPCs, the realtime `LoRecord` and whiteboard protocols, and the generated
course JSON — asserting that conforming data is accepted and malformed data rejected.
`tests/mutation/schema-snapshot.test.ts` snapshots the schemas themselves as JSON Schema, so a
renamed column shows up as a snapshot diff rather than a runtime surprise.

## Mutation testing

**Protects** the assertions themselves: a mutant is a small deliberate bug (a flipped comparison,
a removed condition), and a surviving mutant is a behaviour no test pins down. Two Stryker runs
share the tooling and differ in scope.

### Targeted run (`mutation`)

Stryker over twelve modules of the model, time and gen libraries where a flipped comparison
silently corrupts a dashboard, a course tree or generated output: `search.ts`, `lo-tree.ts`,
`lo-utils.ts`, `course-utils.ts`, `markdown-utils.ts`, `type-utils.ts`, `base-calendar-model.ts`,
`base-lab-model.ts`, `calendar-utils.ts`, `lab-utils.ts`, `lr-utils.ts` and the gen
`templates/utils.ts`. Thresholds: high 85, low 75, break 90 (the measured score is 93.6). The
modules below 90 (`lo-tree.ts` 74.5, `search.ts` 84.5, `base-lab-model.ts` 87.4) are held there by
equivalent mutants: optional chaining on values that are always defined and a fence type that
`searchHits` computes but never returns.

```bash
pnpm test:mutation            # stryker run tools/config/stryker.config.json
```

It runs its own Vitest config (`tools/config/vitest.config.mutation.ts`) listing the unit and property files
that cover those modules, with the root config's workspace aliases and setup file (Rule 0115;
without them the gen suites cannot load and every gen mutant reads as NoCoverage). The nightly `mutation` job runs it and fails below the break
threshold (Rule 0113), then `pnpm check:mutation-floors` holds each module to its own floor in
`tests/mutation/mutation-floors.json` with the same 2-point ratchet as coverage (Rule 0114);
`pnpm test:mutation` runs it locally.

### Comprehensive run (`mutation-nightly`)

```bash
pnpm test:mutation:nightly    # about 20 minutes on 4 cores, 25 on a GitHub runner
pnpm check:mutation-floors reports/mutation-nightly/mutation.json \
  --floors tests/mutation/nightly-mutation-floors.json --stale warn
```

Stryker over every TypeScript source file under `packages/*/*/src` and `packages/*/*/*/src`
(`tools/config/stryker.nightly.config.json`), the same files the coverage run measures, against the unit, BDD
and contract suites (`tools/config/vitest.config.mutation-nightly.ts`, Rule 0116). The baseline on 2026-09-26
was 58.5% over 95 modules and 6,073 scored mutants, identical across three runs; 1,896 of those
mutants sit in code no test reaches, so the report doubles as a map of where tests are missing.

- Each module has a floor in `tests/mutation/nightly-mutation-floors.json`. A module below its
  floor, or a new module with no floor, fails the night and is named in the job summary
  (Rule 0117). Add the floor with `--update` in the commit that adds the module.
- A module 2 or more points above its floor is listed in the job summary as a floor to raise and
  does not fail the night (Rule 0119); raise it with `--update` in any later change.
- The run mutates files in place, because a `vi.mock` by relative `node_modules` path cannot
  match inside Stryker's symlinked sandbox. `disableTypeChecks` names only the mutated files
  (their instrumented code would otherwise fail the strict check in `tests/unit/types`), so only
  mutated files are touched, and `git diff --exit-code --stat` runs after Stryker even when it fails, so a
  source left mutated fails the night (Rule 0118). Locally, an interrupted run leaves mutated
  sources behind: restore them with `git checkout -- packages`.

### Changed modules on every pull request (`mutation-pr`)

```bash
pnpm test:mutation:pr                      # modules changed since the merge base with origin/main
pnpm test:mutation:pr --base <ref>         # ... or MUTATION_BASE_REF=<ref>
```

The nightly run finds a weakened module the morning after it merged. `tools/scripts/checks/mutation-pr.ts` mutates only
the library modules a pull request changes, with the nightly configuration, and holds each to its nightly floor
before it merges (Rules 0618, 0619): below the floor, or a new module with no floor, fails; a module that rose only
warns. A change that touches no library module passes without running Stryker, and with no base to compare against
the check fails rather than pass on nothing. The `mutation-pr` job in `ci.yml` runs it and writes the table to the
job summary.

Details and how to read a survivor: [MUTATION-TESTING.md](./MUTATION-TESTING.md).

## BDD and executable specs

**Protects** the requirements: a scenario in `tests/bdd/features/` is a statement about the
product that fails when the product stops doing it.

**How.** Each of the 21 Node-level feature files (100 scenarios) is loaded by its steps file with
[`vitest-cucumber`](https://vitest-cucumber.miceli.click/), inside the ordinary Vitest run, so
there is one runner and no second CI job. The binder fails the run when a scenario or step is
on one side only, which is what keeps the Gherkin from drifting back into prose. Steps drive
product code and never assert on a fixture; Supabase, the course host and `$state` are the only
stand-ins.

**Proves it can fail.** Changing one expected value in a feature file turns its run red; every
bound feature was checked that way when it was bound. Tier O fails a feature that nothing
binds, an EARS keyword Gherkin would silently drop, and an `@ignore` tag.

**What it does not cover.** Existing behaviour that only a browser can check, and that no test
checks yet, is prose in [specifications/](../specifications/README.md), which names the tier
that covers each scenario in part. Every executable scenario sits under a `Rule:` block. Writing and binding a scenario:
[EARS-METHODOLOGY.md](./EARS-METHODOLOGY.md).

## The reader's UI contract, and dev-server smoke tests

**What.** The reader's browser behaviour is written as `@ui` EARS Rules in
`tests/bdd/features/ui/` (33 Rules, 40 scenarios: layout, navigation, cards, reading width,
themes, course tools, quizzes, notebooks, slides and WCAG 2.1 AA). Each scenario is proved by
one Playwright test in `src/apps/reader/tests/e2e/`, titled with the scenario and tagged with the
Rule id.

**How.** `pnpm test:ears:audit` binds the two statically: a scenario with no test
(`unproved-scenario`), a test whose title or Rule id matches no scenario (`orphan-ui-test`) and
a skipped test (`rule-not-run`) fail it. The tests run with `src/apps/reader/playwright.config.ts`
against an isolated `vite dev` on port 5173 with authentication enabled and Supabase directed to
a local discard fixture.
The config supplies test OAuth credentials and explicitly preloads the shared GitHub stub into the
server process. No production login endpoint or trusted identity header is added. Auth-dependent
specs call `signInAs` to obtain real signed cookies through HTTP; store seeding is limited to
rendering/presence fixtures and the deliberate forgery test. `authentication.spec.ts` additionally
checks navigation, reload and logout against the reader hooks. Unshipped protected-route fixtures
on ports 5178/5179 prove server rejection of browser forgery and a fixture-secret cookie under a
production configuration. #320's personal-data route should replace this fixture assertion once
merged. The three ports must be free; an existing dev server is never reused.

```bash
pnpm test:e2e:reader --project=chromium              # the whole contract
SVELTEKIT_ADAPTER=node pnpm build && pnpm test:identity:built # built reader and preceding-session compatibility
pnpm test:e2e:reader --project=chromium -g @rule-0032  # one Rule
```

**When.** Every pull request targeting `main` runs the contract in Chromium (`ui-contract` in `ci.yml`), and it
and the audit are required by `ci-success`. Release candidates run it in Chromium, Firefox and
WebKit.

The catalogue and live apps keep thin smoke tests in `src/apps/<app>/tests/e2e/smoke.spec.ts`
(live 5174, catalogue 5175), run locally with `pnpm test:e2e:catalogue` and `:live`. The root has
no Playwright config on purpose: a bare `playwright test` would collect every Vitest file in the
repo, so `pnpm test:e2e` chains the per-app configs instead.

## Release testing

Run `release-testing.yml` by hand on the release pull request's branch (`gh workflow run release-testing.yml --ref release-please--branches--main--components--tutors`) and it compares the candidate against what is published:
the CLI's output for the reference course, a reader build comparison, benchmarks and smoke tests
against a deployed preview. The scripts run under Node with tsx and live in `tests/release/scripts/`.

```bash
pnpm exec tsx tests/release/scripts/run-release-tests.ts --mode=all --ref=v17.1.0
pnpm exec tsx tests/release/scripts/run-release-tests.ts --mode=cli --ref=v17.1.0
```

Gates, comparators, working directories and the go/no-go rule:
[../tests/release/RELEASE-TESTING.md](../../../tests/release/RELEASE-TESTING.md). Branch model and
versioning: [Release-Strategy.md](../Release-Strategy.md).

## The release harness

A separate project, outside this repository, stands up the **candidate image** and the
**production tag** side by side and compares them: an A/A run first to measure the noise floor,
then A/B on the same journeys, claims for every intended difference, plus migration, upgrade,
post-deploy and kind-cluster phases and a mutant run to prove the comparison detects planted
faults. It reuses this repo's course arbitrary and can point the tier G journeys at a second
stack by changing the URLs.

It is not wired into this repository yet: nothing here publishes an image for it to fetch and no
workflow dispatches it. Treat its findings as pre-release evidence recorded by hand until that
lands.

## CI schedule

### `ci.yml` — push to `main`, and every PR to `main`

| Job | What it does |
|---|---|
| `build-and-test` | Install, copy `.env.example` into the four apps, `svelte-kit sync`, `pnpm build`, `pnpm api-report:check`, three `check` steps (`continue-on-error`, [#53](https://github.com/tutors-sdk/tutors-mono-repo/issues/53)), `pnpm lint`, `pnpm check:knip`, `vitest run --coverage`, `pnpm check:coverage-floors`, `pnpm test:fuzz` |
| `platform-conformance` | `pnpm check:k8s --out rendered`, kubeconform against the rendered manifests, and kubeconform must reject the invalid-manifest fixture |
| `container-smoke` | Matrix over reader, catalogue, live, time: build the image, `pnpm check:container --image … --app …`; the reader a second time with `--env PUBLIC_ANON_MODE=FALSE` so its sign-in pages are probed with authentication enabled |
| `container-smoke-fixtures` | The faulty-image fixture: healthy passes; `readonly`, `uid` and a headerless app all fail as expected |
| `dependency-audit` | `pnpm check:audit --base-dir base` on PRs (only new advisories), `pnpm check:audit` on `main` |
| `mutation-pr` | `pnpm test:mutation:pr` against the PR's base: Stryker over the changed library modules, each held to its nightly floor; the table goes to the job summary |
| `bundle-budgets` | Build all four apps with `SVELTEKIT_ADAPTER=node`, then `pnpm check:bundle` and `pnpm check:server` |
| `generator-diff` | Only when the PR touches `src/course/{generator,model,types}`, `tools/scripts/release/tutors-at.mjs`, `tests/generator/` or `tools/scripts/checks/generator-*`: the planted-change self-test, then every difference must be claimed |
| `ears-audit` | `pnpm test:ears:audit`: the structure of the `Rule:` blocks in `tests/bdd/features` (one shall, system name, EARS tag, unique id, a scenario per Rule). Only violations outside `tests/bdd/ears-audit-baseline.txt` fail. It also binds each `@ui` and `@journey` scenario to the Playwright test with its title |
| `CI success` | Needs every job above; a skipped or cancelled job counts as a failure. The one required check |

`codeql.yml` and `zizmor.yml` also run on every PR (CodeQL for JavaScript/TypeScript, zizmor over
the workflows). `scorecard.yml` runs weekly and on pushes to `main`. `sonarcloud.yml` runs on every
push to `main`, every PR to `main` and every Saturday ([SonarCloud](#sonarcloud)).

### `sonarcloud.yml` — push to `main`, every PR to `main`, Saturdays 04:43 UTC, or `workflow_dispatch`

#### SonarCloud

[SonarCloud](https://sonarcloud.io/project/overview?id=tutors-sdk_tutors-mono-repo) analyses the
repository from CI (Rule 0941), not with its automatic analysis: automatic analysis runs only on
pushes and PRs, cannot be scheduled and imports no coverage.

| Job | What it does |
|---|---|
| `token` | Checks that `SONAR_TOKEN` is available. Without it (a PR from a fork or Dependabot, or before the secret exists) it leaves a notice and the analysis is skipped; nothing fails |
| `analyse` | Install, `svelte-kit sync`, `pnpm build`, then `vitest run --coverage`, which writes `coverage/lcov.info`, then `SonarSource/sonarqube-scan-action` (pinned by SHA; it downloads the scanner from binaries.sonarsource.com, not a container image). A failed scan only warns on a PR and fails on `main` |

`sonar-project.properties` holds the settings: the project key and organisation, `tests/`, the
Playwright suites under `src/apps/*/tests/` and any `*.test.*` or `*.spec.*` file classified as tests
(the production security and bug rules do not apply to them), the deliberately broken fixtures
excluded, `sonar.javascript.lcov.reportPaths=coverage/lcov.info`, and coverage counted over what
Vitest measures (Rule 0110), so `tools/`, configuration files and vendored static assets are not
counted as uncovered.

The workflow runs the unit tests itself rather than taking `ci.yml`'s coverage as an artifact: the
Saturday run has no `ci.yml` run to take it from (scheduling `ci.yml` would rerun its whole matrix,
and `mutation-pr` and `generator-diff` read a push's or PR's diff), and reading another workflow's
artifact needs `workflow_run`, which would hand the secret to a fork's code. The cost is about a
minute of tests. `ci.yml` stays the gate for failing tests and coverage floors; `CI success` does not
need the SonarCloud job, so a SonarCloud outage never blocks a merge.

What a maintainer does once, in this order:

1. In SonarCloud, turn **off** Automatic Analysis (Administration > Analysis Method). A CI analysis
   fails while it is on.
2. In SonarCloud, create a token (My Account > Security) and add it to the repository as the
   `SONAR_TOKEN` Actions secret.

Until both are done the job is skipped with a notice. Run the workflow by hand (`workflow_dispatch`)
to see the first analysis.

### `nightly.yml` — 03:00 UTC, or `workflow_dispatch`

| Job | What it does |
|---|---|
| `contract-snapshots` | `pnpm test:contract` |
| `mutation` | `pnpm test:mutation`, failing below Stryker's break threshold, then `pnpm check:mutation-floors`; uploads the HTML and JSON report |
| `mutation-nightly` | `pnpm test:mutation:nightly` over every library module, then `pnpm check:mutation-floors` against the nightly floors with a step summary, then `git diff --exit-code --stat`; uploads the report |
| `suite-health` | `vitest run --retry=0` with a JSON report, then `pnpm check:test-time` on it |
| `e2e-stack-nightly` | Build reader, catalogue, live and time images, build the fixture courses, bring the stack up, run the journeys on chromium, webkit, firefox and mobile, then the `signed-in` project (signed-in, resilience and authorisation journeys), then the baseline stale-line check; uploads the report and compose logs on failure. Not a PR check |
| `timezone-matrix` | `pnpm test:tz` |
| `lighthouse` | Build the reader image and the fixture course, serve the course, run Lighthouse against three pages and record the samples |
| `load` | Prove the thresholds bite (`P95_MS=0 --expect-fail`), three 3-minute load runs recorded for baselining, then a 45-minute soak |
| `generator-corpus` | Regenerate the pinned public courses at upstream HEAD and diff against last night's cached snapshot |
| `report` | Writes the job table into the run summary and fails if any job failed |

`rc-validation.yml`, which ran on pushes to `rc/**` branches, is gone: releases stopped using `rc/**` after 16.2.0, one of its gates could not pass as written, and the rest duplicated `ci.yml`, which runs on the release pull request like any other ([docs/RELEASES.md](../../RELEASES.md)).

### `release-testing.yml` — `workflow_dispatch`, with a baseline version

Gate 6a artifact regression, 6b performance benchmark, 6c smoke tests against the deployed
preview, then a report that blocks on 6a and 6c and warns on 6b.

### `release-claims.yml` — push to `release/**`, and every PR to `main`

`pnpm check:release-claims`: `release/claims.yaml` exists and is a claims file the release harness
would accept. The same validator runs over the committed file in every PR through
`tests/conformance/release-claims.test.ts`.

Its second job runs `pnpm check:migrations` (`tools/scripts/checks/migrations.ts`): the migrations added
since `main` may not be destructive unless a `migration` claim covers them, and the layout rules
(names, order, merged files immutable) hold. Rules and rationale: [MIGRATIONS.md](../MIGRATIONS.md).
The rules are unit-tested in `tests/conformance/migrations.test.ts`.

### `release-dispatch.yml` — push to `release/**`, and the release pull request's branch

Not a test tier: it tags the pushed commit `vX.Y.Z-rc.N`, publishes that tag's images and
dispatches the separate release harness, which compares the candidate with production. See
[Release-Strategy.md](../Release-Strategy.md#release-harness).

## Debugging

```bash
# One file, one test
pnpm exec vitest run tests/unit/time/calendar-utils.test.ts
pnpm exec vitest run -t "pivots rows by student"

# Why is this test not running anywhere?
pnpm exec vitest run tests/suite-health          # tier O names uncollected files

# A ratchet failed: which line?
pnpm exec vitest run tests/architecture          # prints added and stale baseline lines
pnpm architecture-report                         # full violation list with paths

# A property failed
FUZZ_SEED=<seed> FUZZ_PATH=<path> pnpm test:fuzz

# A timezone-only failure
pnpm test:tz -- tests/unit/time

# A journey failed in CI
pnpm e2e:stack:fixture && pnpm e2e:stack:up
pnpm test:e2e:stack --project=chromium --debug
docker compose -f tests/e2e-stack/compose.yaml logs --no-color
pnpm exec playwright show-report playwright-report/e2e-stack
pnpm e2e:stack:down

# The image, not the app
pnpm check:container --image quay.io/tutors-sdk/tutors-reader:local --app reader

# The public surface changed
pnpm api-report && pnpm test:contract -u        # commit both

# Coverage
pnpm test:coverage && open coverage/index.html
```

Playwright artefacts land in `playwright-report/e2e-stack` and `test-results/e2e-stack` for tier
G, and in `src/apps/<app>/playwright-report/` for the smoke configs. CI uploads both on failure.

## Known gaps

- Coverage over every source file is about 58% lines (floors in `tests/suite-health/coverage-floors.json`, Rules 0110 to 0112); `src/apps/time`, `src/course/creation` and the UI component packages are near zero.
- `@testing-library/svelte` is an unused dependency; component rendering is covered by the UI
  contract in a real browser instead.
- Specified scenarios that only a browser can check are prose: [specifications/](../specifications/README.md).
- Only the twelve targeted modules are held to 90% mutation; the comprehensive nightly run holds every other module at its measured floor, 58.5% overall.
- The root `pnpm check` script needs the fixes described above.
- The schema carries known gaps (`tests/data/schema/known-gaps.txt`): tables and functions no migration creates. The
  authorisation matrix's known-gaps file is empty. Both files may only shrink.
- No Playwright configuration retries (Rule 0620), so a flaky journey fails the night; that is the point.
