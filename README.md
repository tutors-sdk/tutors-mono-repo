# Tutors Mono Repo

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tutors-sdk/tutors-mono-repo/badge)](https://scorecard.dev/viewer/?uri=github.com/tutors-sdk/tutors-mono-repo) [![OpenSSF Baseline](https://www.bestpractices.dev/projects/15165/baseline)](https://www.bestpractices.dev/projects/15165)

A modern monorepo for the Tutors educational platform - an open-source course reader and learning management system built with Svelte 5, SvelteKit, and TypeScript.

## Release readiness

Before cutting a release, read the [daily A3](https://tutors-sdk.github.io/tutors-release-harness/a3.html) and the [overnight readiness page](https://tutors-sdk.github.io/tutors-release-harness/readiness.html) from the [release harness](https://github.com/tutors-sdk/tutors-release-harness). Both rebuild every night after the nightly A/A and Main to RC runs, with no manual step.

## Quick start

Ten minutes from clone to a rendered course. Requires Node.js >= 26.13.0 (`.nvmrc` pins the version CI uses) and pnpm 11.24.0, the version `packageManager` in `package.json` pins; the command below installs that exact pnpm version directly with npm.

```bash
git clone https://github.com/tutors-sdk/tutors-mono-repo.git
cd tutors-mono-repo
npm install --global "$(node -p "require('./package.json').packageManager")"
pnpm install
cp .env.example .env
pnpm dev
```

Then open **http://localhost:5173/course/reference-course**.

That is it. `pnpm dev` builds the three UI packages in the right order and starts the reader. The copied `.env` sits at the repository root and all four apps read it. It has `PUBLIC_ANON_MODE=TRUE`, so no Supabase project, GitHub OAuth app or other backend is needed; the reader fetches the course straight from `https://reference-course.netlify.app/tutors.json`. Any published Tutors course works the same way: `http://localhost:5173/course/<course-id>`.

If the page says **404 Page Not Found**, the reader could not reach `reference-course.netlify.app`: offline, behind a firewall, or a typo all look the same to the browser. [CONTRIBUTING.md](CONTRIBUTING.md#if-the-course-does-not-load) shows how to serve a course from your own machine instead.

New here? Read [docs/COURSE-PAGE-WALKTHROUGH.md](docs/COURSE-PAGE-WALKTHROUGH.md) next. It follows that URL through the code to the rendered cards, naming every file on the way. Then pick something from the [`good first issue`](https://github.com/tutors-sdk/tutors-mono-repo/labels/good%20first%20issue) list.

## Features

- 📚 **Course Reader** - Beautiful, responsive course content viewer
- 🎨 **Theming** - Multiple themes with accessibility support
- 🌍 **Internationalization** - Multi-language support
- 📊 **Analytics** - Time tracking and engagement metrics
- 👥 **Community** - Live presence and collaboration features
- 🔐 **Authentication** - Secure user management
- ♿ **Accessibility** - WCAG compliant with reduced motion support

## Structure

This repository uses pnpm workspaces. Directory names and package names differ, so every table below shows both: the **Package** column is what you pass to `pnpm --filter`. Aligning the two is tracked in [#233](https://github.com/tutors-sdk/tutors-mono-repo/issues/233).

### Applications

| Directory | Package | What it is | Dev port |
|---|---|---|---|
| `src/apps/reader` | `tutors-reader` | The course reader (the app behind tutors.dev) | 5173 |
| `src/apps/catalogue` | `tutors-catalogue` | Course catalogue | 5175 |
| `src/apps/live` | `tutors-live` | Live dashboard: presence, stats and heat maps, and the `/api/live/*` read API | 5174 |
| `src/apps/time` | `tutors-time` | Student activity and time-tracking dashboard | 5176 |
| `src/apps/validator` | `tutors-validator` | Published course and private local ZIP validation | 5177 |

### Packages

**Foundation layer.** Plain TypeScript workspace packages under `packages/jsr/` (the folder keeps its name from when they were published to JSR with Deno). The course tools among them ship as one npm package, `tutors` (`src/apps/cli/npm/tutors`, `npx tutors`), and as single executables on each release; `tools/jsr-forward/` keeps the old `jsr:@tutors/...` build commands working (issue #640).

| Directory | Package | What it is |
|---|---|---|
| `src/course/model` | `@tutors/tutors-model-lib` | Core data models, types and the course-tree utilities |
| `src/services/time` | `@tutors/tutors-time-lib` | Time tracking utilities |
| `src/course/generator` | `@tutors/tutors-gen-lib` | Course generation utilities |
| `src/course/generator/tutors` | `@tutors/tutors` | The generator that turns a course folder into `tutors.json` |
| `src/course/generator/tutors-lite` | `@tutors/tutors-lite` | Static HTML course generator |
| `src/course/creation` | `@tutors/tutors-create` | Course scaffolder (CLI and reader wizard) |
| `src/course/types` | `@tutors/tutors-types` | The shared types every layer uses; imports nothing outside itself (see `docs/guides/SHARED-TYPES.md`) |
| `src/platform/identity` | `@tutors/identity` | Verified actor and session contracts with no framework or database imports |
| `src/services/community/realtime` | `@tutors/realtime` | Realtime port: topics, the adapter contract and a budgeted gateway, with no broker imports |

**Foundation layer, Svelte.**

| Directory | Package | What it is |
|---|---|---|
| `src/platform/logger` | `@tutors/logger` | Logging utility and server request logger |
| `src/platform/metrics` | `@tutors/metrics` | Prometheus registry, request middleware and `/metrics` endpoint |
| `packages/svelte/utils/live-events` | `@tutors/live-events` | Tutors Live event contract, service catalogue, rotating session token and browser emitter |
| `packages/svelte/utils/live-store` | `@tutors/live-store` | Tutors Live server side: bus, presence store, TimescaleDB warehouse, metrics and observation rules |
| `src/platform/runtime` | `@tutors/runtime` | Server runtime seams: the clock (`HARNESS_NOW`) and the `/version` endpoint |
| `src/platform/app-config` | `@tutors/app-config` | Shared Vite and SvelteKit build options supplied through each app's `vite.config.ts` |

**Core services.**

| Directory | Package | What it is |
|---|---|---|
| `src/platform/runes` | `@tutors/runes` | Svelte 5 reactive state shared across packages |
| `src/services/course` | `@tutors/course` | Loads `tutors.json`, builds the course tree, converts Markdown |
| `src/services/data` | `@tutors/data-api` | The typed data API browser packages use to reach personal data |
| `src/ui/accessibility` | `@tutors/a11y` | Accessibility utilities |
| `src/platform/i18n` | `@tutors/i18n` | Internationalization (six locales) |

**Feature services.**

| Directory | Package | What it is |
|---|---|---|
| `src/ui/themes` | `@tutors/themes` | Theme management, icon sets and card styles |
| `src/course/quiz` | `@tutors/quiz` | Parses quiz definitions authored in course markdown, and scores answers |
| `src/services/community` | `@tutors/community` | Presence and community features |
| `src/services/identity/connect` | `@tutors/connect` | User profiles, course activity and injected sign-in/sign-out |
| `src/services/identity/sveltekit` | `@tutors/identity-sveltekit` | Better Auth server and browser adapter |
| `src/services/community/realtime-supabase` | `@tutors/realtime-supabase` | Supabase Realtime adapter for `@tutors/realtime` |
| `src/platform/rbac` | `@tutors/rbac` | Role resolution and content locking |
| `src/platform/privacy` | `@tutors/privacy` | Consent management |
| `src/ui/tours` | `@tutors/tour` | Guided product tours |

**UI layer.** Strict one-directional dependency: `ui-components → ui-navigators → ui-primitives`.

| Directory | Package | What it is |
|---|---|---|
| `src/ui/primitives` | `@tutors/ui-primitives` | Leaf components: Icon, Image, Menu, Sidebar, toasts |
| `src/ui/navigation` | `@tutors/ui-navigators` | Navigation chrome: MainNavigator, SecondaryNavigator, Footer, TutorsShell |
| `src/ui/components` | `@tutors/ui-components` | Learning-object components, cards, time views, and the shared `styles.css` every app imports |

### Services

Long-running processes that are not SvelteKit apps. They are pnpm workspaces under `services/` and are deployed as their own images.

| Directory | Package | What it is |
|---|---|---|
| `services/live-ingest` | `@tutors/live-ingest` | Consumes `tutors.live.*` from the message bus into Valkey and TimescaleDB. See [services/live-ingest/README.md](services/live-ingest/README.md) |

## Getting Started

### Prerequisites

- Node.js >= 26.13.0 (`.nvmrc` pins the version CI uses)
- pnpm 11.24.0 (the quick start installs the version `package.json` pins)
- `kubectl` or `kustomize` on your `PATH`, for the platform conformance tests in `pnpm test`

### Installation

The [Quick start](#quick-start) above is the whole install, for every app. All four read the single `.env` at the repository root: each app's `vite.config.ts` uses `createViteConfig` from `@tutors/app-config/vite`, which sets Vite's `envDir` and the SvelteKit plugin's `env.dir` to the root so `$app/env/public` and `$app/env/private` resolve from the same file. There is nothing further to copy.

Deployed builds are unaffected by this: they have no `.env` file and read their configuration from the platform environment.

### Development

```bash
# Reader (builds the UI packages first, then starts on :5173)
pnpm dev

# Other apps
pnpm --filter tutors-catalogue dev   # :5175
pnpm --filter tutors-live dev        # :5174
pnpm --filter tutors-time dev        # :5176
pnpm dev:validator                    # :5177

# Minimum bar before opening a PR
pnpm lint
pnpm test
pnpm check
```

CI gates a pull request on more than these three; [CONTRIBUTING.md](CONTRIBUTING.md#what-ci-checks-on-your-pull-request) lists every check and how to run it.

`pnpm dev` is a shortcut for `pnpm --filter tutors-reader dev`. The UI packages (`ui-primitives`, `ui-navigators`, `ui-components`) have no build step: the apps import their source, components and `@tutors/ui-components/styles.css` alike, so an edit to one shows up without a rebuild.

### Building

```bash
# Build the reader and every workspace package it depends on, in order
pnpm build
```

The `...` suffix in `pnpm --filter tutors-reader... build` (which is what `pnpm build` runs) means "this package and all its workspace dependencies".

### Containers

The apps also build as containers. `compose.yaml` at the repository root brings
up all four locally, and `operate/deploy/k8s` holds kustomize bases with per-app
overlays. Setting `SVELTEKIT_ADAPTER=node` switches a build from `adapter-auto`
to `adapter-node`; leaving it unset keeps the Netlify build path unchanged. See
[docs/LOCAL-CONTAINERS.md](docs/LOCAL-CONTAINERS.md) for the local standup, and
`operate/observability/compose.yaml` for the Prometheus and Grafana stack.

## Documentation

Docs live in five places. This is the index.

| Read this | When you want to |
|---|---|
| [docs/COURSE-PAGE-WALKTHROUGH.md](docs/COURSE-PAGE-WALKTHROUGH.md) | Understand how one course page gets from URL to pixels. **Start here.** |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Set up, find an issue, and know what a PR needs |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Look something up: every package, service and data flow, in depth |
| [docs/guides/testing/TESTING-OVERVIEW.md](docs/guides/testing/TESTING-OVERVIEW.md) | See the test tiers on one page; [docs/guides/testing/TESTING.md](docs/guides/testing/TESTING.md) is the long form and [tests/TESTING.md](tests/TESTING.md) the per-directory reference |
| [docs/guides/testing/EARS-METHODOLOGY.md](docs/guides/testing/EARS-METHODOLOGY.md), [docs/guides/testing/MUTATION-TESTING.md](docs/guides/testing/MUTATION-TESTING.md) | Write BDD specs or run the mutation suite; start with `pnpm ears:dashboard` to browse every requirement |
| [docs/guides/RBAC.md](docs/guides/RBAC.md), [docs/guides/WHITEBOARD.md](docs/guides/WHITEBOARD.md), [docs/guides/PERSONAS.md](docs/guides/PERSONAS.md) | Work on a specific feature area |
| [docs/guides/Release-Strategy.md](docs/guides/Release-Strategy.md), [tests/release/RELEASE-TESTING.md](tests/release/RELEASE-TESTING.md) | Cut or validate a release |
| [docs/LOCAL-CONTAINERS.md](docs/LOCAL-CONTAINERS.md), [operate/deploy/README.md](operate/deploy/README.md) | Run in containers or deploy to a cluster |
| [docs/DATA-INVENTORY.md](docs/DATA-INVENTORY.md), [docs/PRIVACY-POLICY-TEMPLATE.md](docs/PRIVACY-POLICY-TEMPLATE.md), [.github/SECURITY.md](.github/SECURITY.md) | Privacy, data and security posture |
| [docs/okf-guide.md](docs/okf-guide.md) | Generate the Open Knowledge Framework export |

## Technology Stack

- **Framework:** SvelteKit 3 with Svelte 5
- **Language:** TypeScript
- **Styling:** Tailwind CSS 4.x + Skeleton UI
- **Package Manager:** pnpm workspaces
- **Code Formatting:** Mermaid, Shiki syntax highlighting
- **Markdown:** markdown-it with KaTeX support

## Architecture

The monorepo follows a layered architecture with clear dependency boundaries:

1. **Foundation** → No internal dependencies
2. **Core Services** → Depend on foundation
3. **Feature Services** → Depend on core + foundation
4. **UI Primitives** → Low-level components (Icon, Menu, Sidebar, Image)
5. **UI Navigators** → Navigation chrome (MainNavigator, Footer, TutorsShell)
6. **UI Components** → Domain components (learning objects, time views) + pre-compiled CSS
7. **Applications** → Consume packages as needed

Only `@tutors/realtime-supabase` drives Supabase Realtime channels; everything else publishes and subscribes through the `@tutors/realtime` gateway, which owns the per-tab budget, jittered rejoin and counts. The one exception is the whiteboard editor (`src/apps/reader/static/excalidraw-editor.html`): a static page cannot import workspace packages, so it opens its own `wb:{roomId}` channel and carries the same event cap and jittered rejoin inline, outside the gateway's per-tab count, until phase 4 (#477) routes it through the parent ([WHITEBOARD.md](docs/guides/WHITEBOARD.md)). `tests/architecture/realtime-boundary.test.ts` fails on any other file that opens a channel.

Only `@tutors/identity-sveltekit` imports auth providers. Its `/server` export resolves a verified, request-scoped `locals.actor`; `/client` implements the injected sign-in/sign-out port. Browser entry points cannot reach server modules or private environment variables, including through barrels.

The reader uses the GitHub-only Better Auth stateless adapter. See [identity rollout](docs/guides/identity-rollout.md) for configuration, session continuity and the required preceding rollout/rollback checkpoints before releasing the adapter cleanup.

The three UI packages follow a strict one-directional dependency flow: `ui-components → ui-navigators → ui-primitives`.

Browser packages reach personal data only through the typed data API, `@tutors/data-api` (a core package): never through the database client, which only the Realtime/public-read factory and server code may import. See [docs/guides/SERVER-WRITES.md](docs/guides/SERVER-WRITES.md#the-data-api-the-seam).

That is the vertical view, which answers "what may depend on what". [docs/COURSE-PAGE-WALKTHROUGH.md](docs/COURSE-PAGE-WALKTHROUGH.md) is the horizontal view, which answers "where does this pixel come from". Most changes need the second one.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

See LICENSE file for details.

## Links

- **Documentation:** [tutors.dev](https://tutors.dev)
- **Issues:** [GitHub Issues](https://github.com/tutors-sdk/tutors-mono-repo/issues)
