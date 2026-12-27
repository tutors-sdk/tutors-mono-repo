# Root scripts

The root `package.json` has 74 scripts. Most of them are CI gates and release tooling that you will
never run by hand. This page sorts them into eight families, in the same order as `package.json`
(JSON has no comments, so the order is the grouping), and says what each one does, when to run it
and whether CI runs it.

**New here? You need five:** `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm test` and `pnpm check`.
They are marked ★ below. Everything else either runs in CI or nightly, or belongs to a maintainer's
release. If CI fails on one of them, the table tells you the command that reproduces it.

A few naming conventions hold across the families:

- `pnpm check` (no suffix) is the type check. `check:<thing>` is a repository check, almost always a
  CI gate, and almost always a script in `tools/scripts/checks/`.
- `test:<suite>` runs a test runner (Vitest, Playwright, Stryker). `test:e2e:<app>` is one app's
  Playwright suite.
- Most `check:*` and `release:*` scripts take flags; the header comment of the script they run lists
  them (`tools/scripts/checks/<name>.ts`, `tools/scripts/<name>.ts`).

"CI" below means `.github/workflows/ci.yml`, the workflow behind the **CI success** check a pull
request needs. "Nightly" is `nightly.yml`. "Release" is a release branch, tag or dispatch.

## 1. Develop

| Script          | What it does                                               | When to run it                           | CI  |
| --------------- | ---------------------------------------------------------- | ---------------------------------------- | --- |
| ★ `dev`         | Starts the reader with `vite dev` on http://localhost:5173 | Working on the reader                    | No  |
| `dev:reader`    | The same as `dev`                                          | Kept so every app has a `dev:<app>` name | No  |
| `dev:validator` | Starts the validator app                                   | Working on the validator                 | No  |

The other apps have no root alias: `pnpm --filter tutors-catalogue dev` (and `tutors-live`,
`tutors-time`); see [CONTRIBUTING.md](../../CONTRIBUTING.md#running-the-other-apps).

## 2. Build and generate

These write files. `docs:site` writes nothing that is committed. The `generate:*` scripts, `api-report` and `slo:alerts` write files that are
committed, and a test fails when the committed copy and the source drift, so run the matching one
when that test tells you to.

| Script                        | What it does                                                                 | When to run it                                                       | CI                              |
| ----------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------- |
| ★ `build`                     | Builds the reader and every workspace package it depends on, in order        | Before `check:bundle`, `check:server` or a container build           | Yes                             |
| `generate:okf`                | Writes the Open Knowledge Format bundle under `docs/knowledge-graph/`        | After a large structural change; see [okf-guide.md](../okf-guide.md) | No                              |
| `generate:tutors-json-schema` | Writes `src/course/types/tutors-json.schema.json` from the TypeScript schema | After changing `TUTORS_JSON_SCHEMA`                                  | No (a unit test compares them)  |
| `generate:vento-templates`    | Writes the generator's `vento-templates.ts` from the `.vto` files            | After editing a `.vto` template                                      | No (a BDD Rule compares them)   |
| `api-report`                  | Rewrites `reports/api/*.api.md`, the public surface of the libraries         | After changing a library's exports                                   | No (CI runs `api-report:check`) |
| `docs:site`                   | Builds the [API site](API-SITE.md) into `tools/docs-site/dist`                | To read your doc comments as pages, or when its workflow fails       | Yes, in `docs-site.yml`         |
| `slo:alerts`                  | Rewrites the Grafana alert rules from `release/slo.yaml`                     | After editing `release/slo.yaml`                                     | No (release runs `check:slo`)   |

## 3. Before a pull request

| Script         | What it does                                                           | When to run it                                                   | CI                    |
| -------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------- |
| ★ `check`      | `svelte-check` on the reader, catalogue, live, time and validator apps | Before every PR                                                  | Yes, one step per app |
| ★ `lint`       | ESLint over the repository                                             | Before every PR                                                  | Yes                   |
| `format`       | Prettier, rewriting files                                              | On the files you touched only; the repo is not formatted in bulk | No                    |
| `format:check` | Prettier, listing files that drift                                     | To see whether your files drift; red on `main`, so not a gate    | No                    |
| `check:all`    | `check`, `test`, `test:contract` and `build` in a row                  | A long local run before a large PR                               | No                    |

`pnpm test` (family 4) is the third of the three checks the pull request template asks for.

## 4. Test

| Script                  | What it does                                                                      | When to run it                                                     | CI                                         |
| ----------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------ |
| ★ `test`                | Vitest over `tests/`: unit, BDD steps, component, contract and repository suites  | Before every PR                                                    | Yes, with coverage                         |
| `test:watch`            | Vitest in watch mode                                                              | While writing tests                                                | No                                         |
| `test:coverage`         | `test` with v8 coverage, against the floors                                       | Before `check:coverage-floors`                                     | Yes (as `pnpm exec vitest run --coverage`) |
| `test:bdd`              | Only the BDD steps bound to `tests/bdd/features/`                                 | Working on a feature file                                          | Yes (inside `test`)                        |
| `test:ears:audit`       | The shape of every EARS `Rule:`; `--next-id` prints the next free Rule id         | After adding or changing a Rule                                    | Yes                                        |
| `test:contract`         | `tests/contract/`: API surface snapshots and Zod shapes                           | After changing a shared shape                                      | Yes (inside `test`), and nightly           |
| `test:fuzz`             | The property suites                                                               | After changing the model, time or generator libraries              | Yes                                        |
| `test:tz`               | Unit and property suites under three timezones                                    | After changing time or calendar code                               | Nightly                                    |
| `test:runway`           | Only the repository-level suites (architecture, conformance, security and others) | After changing config, manifests or `tools/`                       | Yes (inside `test`)                        |
| `test:identity:built`   | Signed-session checks against a built reader                                      | After `build` with `SVELTEKIT_ADAPTER=node`, when touching sign-in | Yes                                        |
| `test:mutation`         | Stryker over the twelve targeted modules                                          | Rarely; see [MUTATION-TESTING.md](testing/MUTATION-TESTING.md)     | Nightly                                    |
| `test:mutation:pr`      | Stryker over the library modules your branch changed, against their floors        | When the "Mutation of changed modules" job fails                   | Yes                                        |
| `test:mutation:nightly` | Stryker over every library module                                                 | Never locally, unless measuring a new floor                        | Nightly                                    |

## 5. Browser and end-to-end

| Script                   | What it does                                              | When to run it                                          | CI      |
| ------------------------ | --------------------------------------------------------- | ------------------------------------------------------- | ------- |
| `test:e2e`               | `test:e2e:reader`, then `:catalogue`, then `:live`        | A full local browser pass                               | No      |
| `test:e2e:reader`        | The reader's UI contract (Playwright, against `vite dev`) | After a UI change; `--project=chromium` is what CI runs | Yes     |
| `test:e2e:catalogue`     | The catalogue's smoke suite                               | After a catalogue change                                | No      |
| `test:e2e:live`          | The live app's smoke suite                                | After a live change                                     | No      |
| `test:e2e:validator`     | The validator's suite                                     | After a validator change                                | Yes     |
| `test:e2e:static-reader` | The reader built as a static site                         | After touching the static build                         | Yes     |
| `e2e:stack:fixture`      | Builds the fixture courses the stack serves               | Before `e2e:stack:up`                                   | Nightly |
| `e2e:stack:up`           | Starts the tier G compose stack (Docker)                  | Before `test:e2e:stack`                                 | Nightly |
| `test:e2e:stack`         | The journeys against the running stack                    | Rarely; needs Docker and built images                   | Nightly |
| `test:e2e:stack:ratchet` | Fails on stale lines in the journey baselines             | After `test:e2e:stack`                                  | Nightly |
| `e2e:stack:down`         | Stops the compose stack                                   | After the stack runs                                    | No      |

The stack is described in [tests/e2e-stack/README.md](../../tests/e2e-stack/README.md).

## 6. Repository checks

Each one is a CI or nightly gate. Run one locally when its job fails; the "Run it locally" column of
[CONTRIBUTING.md](../../CONTRIBUTING.md#what-ci-checks-on-your-pull-request) gives the exact command.
Most ratchet against a baseline that may only shrink
([TESTING-OVERVIEW.md](testing/TESTING-OVERVIEW.md#ratchets-baselines-and-quarantine)).

| Script                  | What it does                                                             | When to run it                                                    | CI                      |
| ----------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------- |
| `check:knip`            | Unused files, exports and dependencies                                   | After removing code or a dependency                               | Yes                     |
| `check:portability`     | New ties to Netlify, Supabase or tutors.dev in product code              | After touching hosting or backend code                            | Yes                     |
| `check:coverage-floors` | Coverage against its floors, both ways                                   | After `test:coverage`                                             | Yes                     |
| `check:mutation-floors` | Mutation scores against their floors                                     | After `test:mutation`                                             | Nightly                 |
| `check:test-time`       | Per-file test time budgets, from a Vitest JSON report                    | When a suite gets slow                                            | Nightly                 |
| `check:audit`           | `pnpm audit` against the allowlist                                       | After a dependency change                                         | Yes                     |
| `check:env`             | The environment contract against code, `.env.example` files and overlays | After adding an environment variable                              | Yes, and Netlify builds |
| `api-report:check`      | `reports/api/*.api.md` is up to date                                     | After changing a library's exports                                | Yes                     |
| `check:generator-diff`  | Generated `tutors.json` against the base branch, every change claimed    | After changing the generator                                      | Yes, and nightly        |
| `check:validate-corpus` | `tutors validate` on real courses against a baseline                     | After changing a validator rule                                   | Yes                     |
| `check:bundle`          | Each app's client bundle against its ceiling                             | After `build`                                                     | Yes                     |
| `check:server`          | The built server bundle: ES-module safe, no 5xx                          | After `build` with `SVELTEKIT_ADAPTER=node`                       | Yes                     |
| `check:build-identity`  | The commit and build date appear only on `/version`                      | After `build` with `SVELTEKIT_ADAPTER=node`                       | Yes                     |
| `check:k8s`             | Renders every Kubernetes overlay and checks the policies                 | After touching `operate/deploy/` (needs `kustomize` or `kubectl`) | Yes                     |
| `check:container`       | Smokes a built image as a non-root, read-only container                  | After touching the Dockerfile (needs Docker)                      | Yes                     |
| `check:lighthouse`      | Lighthouse floors on three reader pages                                  | Rarely (needs Docker)                                             | Nightly                 |
| `check:load`            | k6 load or soak against a built image                                    | Rarely (needs Docker)                                             | Nightly                 |

## 7. Release and deploy

Maintainers run these, mostly through workflows; [Release-Strategy.md](Release-Strategy.md) and
[release/SOP.md](../../release/SOP.md) are the procedure. Two are called by name from the
[release harness](https://github.com/tutors-sdk/tutors-release-harness) (`release:rules`,
`release:changelog`), and several from workflows, so none of these names may change without
updating those callers.

| Script                   | What it does                                                                                | When to run it                     | CI                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------- |
| `check:changelog-hint`   | Adds the artefacts a diff moves to the PR title's changelog hint                            | Runs on every PR                   | Every PR (`changelog-hint.yml`)                           |
| `check:migrations`       | Supabase migrations are expand-only                                                         | When you add a migration           | Release branches and PRs from them (`release-claims.yml`) |
| `check:release-claims`   | `release/claims.yaml` is a file the harness accepts                                         | Editing claims                     | Release (`release-claims.yml`)                            |
| `check:openvex`          | `release/openvex.json` is a file the harness accepts                                        | Editing it                         | Release (`release-claims.yml`)                            |
| `check:slo`              | `release/slo.yaml`, and the alerts generated from it                                        | Editing it                         | Release (`release-claims.yml`)                            |
| `release:claims:draft`   | Drafts claim stubs from the Rules that changed between two refs                             | Writing a release's claims         | No                                                        |
| `release:rules`          | Writes `rules.json`, the Rules at a ref                                                     | Read only                          | Release (`release-dispatch.yml`), and the harness         |
| `release:changelog`      | The changelog between two refs, from git                                                    | Read only                          | Release (`release-dispatch.yml`), and the harness         |
| `release:candidate`      | Tags `vX.Y.Z-rc.N`, waits for its images, runs the harness; `--dry-run` prints the commands | Cutting a candidate (pushes a tag) | No                                                        |
| `release:harness`        | Builds the harness dispatch from a local clone; `--run` runs the harness                    | Judging a candidate locally        | No                                                        |
| `release:report-comment` | Renders the harness verdict as the release PR comment                                       | Never by hand                      | `release-harness-report.yml`                              |
| `release:quality`        | Writes the quality record of a commit                                                       | Never by hand                      | Nightly (`quality` job)                                   |
| `promote:image`          | Plans or applies promoting a candidate image to the final tag; `--dry-run`                  | Debugging a promotion              | `image-build.yml` runs the script directly                |
| `deploy:pin`             | Pins the deploy overlays to a release by digest; `--dry-run`                                | After a final tag's images exist   | `deploy-pin-pr.yml`                                       |
| `check:deploy-pins`      | The overlays' pins are well-formed (`--registry`: and still signed)                         | After `deploy:pin`                 | `deploy.yml`                                              |

## 8. Reports

| Script                     | What it does                                                                 | When to run it                  | CI                                             |
| -------------------------- | ---------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------- |
| `ears:dashboard`           | One HTML page of every EARS Rule and its proof, in `reports/ears-dashboard/` | Reviewing or learning the Rules | Yes (step summary)                             |
| `architecture-report`      | Every dependency-cruiser violation, baselined ones included                  | Working on layering             | No (the architecture suite in `test` gates it) |
| `community:first-response` | How long outside contributors wait for a first review (read only, uses `gh`) | Checking the review promise     | No                                             |

## Proposed renames (not done)

The names above are mostly `family:verb` already. Six do not fit, and renaming them is cheap in
this repository but not outside it. They are listed here for a decision, not applied:

| Now                                 | Proposed                                 | Why                                                    |
| ----------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| `api-report`                        | `generate:api-report`                    | It writes committed files, like the other `generate:*` |
| `api-report:check`                  | `check:api-report`                       | Every other gate is `check:<thing>`                    |
| `architecture-report`               | `report:architecture`                    | Groups the three reports                               |
| `ears:dashboard`                    | `report:ears`                            | Groups the three reports                               |
| `community:first-response`          | `report:first-response`                  | Groups the three reports                               |
| `slo:alerts`                        | `generate:slo-alerts`                    | It writes a committed file                             |
| `e2e:stack:fixture`, `:up`, `:down` | `test:e2e:stack:fixture`, `:up`, `:down` | One prefix for the stack                               |

`release:*`, `deploy:pin`, `promote:image` and the release `check:*` scripts stay as they are: the
release harness, the workflows and the release SOP call them by name.
