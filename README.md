# Tutors Mono Repo

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tutors-sdk/tutors-mono-repo/badge)](https://scorecard.dev/viewer/?uri=github.com/tutors-sdk/tutors-mono-repo) [![OpenSSF Baseline](https://www.bestpractices.dev/projects/15165/baseline)](https://www.bestpractices.dev/projects/15165) [![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=tutors-sdk_tutors-mono-repo&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=tutors-sdk_tutors-mono-repo) [![Bugs](https://sonarcloud.io/api/project_badges/measure?project=tutors-sdk_tutors-mono-repo&metric=bugs)](https://sonarcloud.io/summary/new_code?id=tutors-sdk_tutors-mono-repo) [![Vulnerabilities](https://sonarcloud.io/api/project_badges/measure?project=tutors-sdk_tutors-mono-repo&metric=vulnerabilities)](https://sonarcloud.io/summary/new_code?id=tutors-sdk_tutors-mono-repo) [![Code Smells](https://sonarcloud.io/api/project_badges/measure?project=tutors-sdk_tutors-mono-repo&metric=code_smells)](https://sonarcloud.io/summary/new_code?id=tutors-sdk_tutors-mono-repo)

Static analysis runs on [SonarCloud](https://sonarcloud.io/project/overview?id=tutors-sdk_tutors-mono-repo) from CI (`.github/workflows/sonarcloud.yml`: pushes to main, pull requests and every Saturday, with the unit tests' coverage); `sonar-project.properties` holds its settings. See [TESTING.md](docs/guides/testing/TESTING.md#sonarcloud).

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

That is it. `pnpm dev` starts the reader; the packages it uses have no build step. The copied `.env` sits at the repository root and all five apps read it. It has `PUBLIC_ANON_MODE=TRUE`, so no Supabase project, GitHub OAuth app or other backend is needed; the reader fetches the course straight from `https://reference-course.netlify.app/tutors.json`. Any published Tutors course works the same way: `http://localhost:5173/course/<course-id>`.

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

```
src/
  apps/       what people run: reader, catalogue, live, time, validator, and the tutors CLI
  course/     what a course is: types, model, rules, generator, creation, quiz
  platform/   what every app needs: config, identity contracts, logging, metrics, i18n, rbac, privacy, runes
  services/   behaviour and integrations: course loading, data API, time, community, realtime, sign-in
  ui/         Svelte components and styles: primitives, navigation, components, themes, a11y, tours
tests/        every test suite, by kind (unit, bdd, contract, architecture, ...)
tools/        scripts, shared configs (tools/config), patches
operate/      deploy (k8s), observability, supabase migrations
release/      release claims and the release harness inputs
reports/api/  API reports for the published packages
docs/         walkthrough, architecture, guides
```

One rule keeps the areas apart: `course ← platform ← services ← ui ← apps`. Code imports from its own area
or one to its left; `pnpm test:runway` checks it. Each area has a README listing its packages:
[apps](src/apps/README.md), [course](src/course/README.md), [platform](src/platform/README.md),
[services](src/services/README.md), [ui](src/ui/README.md).

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the layout: what each area is for, every package and
who uses it, the apps and what they compose, how data flows and where each boundary is enforced.

Folder names and package names differ. The area READMEs list both: the package name is what you pass to
`pnpm --filter`. Aligning the two is tracked in [#233](https://github.com/tutors-sdk/tutors-mono-repo/issues/233).

The course tools ship as one npm package, `tutors` (`src/apps/cli/npm/tutors`, `npx tutors`), and as single
executables on each release (issue #640).

## Getting Started

### Prerequisites

- Node.js >= 26.13.0 (`.nvmrc` pins the version CI uses)
- pnpm 11.24.0 (the quick start installs the version `package.json` pins)
- `kubectl` or `kustomize` on your `PATH`, for the platform conformance tests in `pnpm test`

### Installation

The [Quick start](#quick-start) above is the whole install, for every app. All five read the single `.env` at the repository root: each app's `vite.config.ts` uses `createViteConfig` from `@tutors/app-config/vite`, which sets Vite's `envDir` and the SvelteKit plugin's `env.dir` to the root so `$app/env/public` and `$app/env/private` resolve from the same file. There is nothing further to copy.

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

Tutors runs from quay.io and pulls nothing from Docker Hub.

- **One Dockerfile, one image per app.** The root `Dockerfile` builds any app, chosen with `--build-arg APP_NAME=<app>`.
- **Published only to quay.io.** [`image-build.yml`](.github/workflows/image-build.yml) pushes `quay.io/tutors-sdk/tutors-<app>` for `reader`, `catalogue`, `live` and `time` from `main`, `rc/**` and release candidate tags; a final release tag promotes the candidate's image (same digest, no rebuild). Pull requests build and Trivy-scan the images but push nothing. The Kubernetes overlays (`operate/deploy/k8s/overlays/<app>`) pin each image by digest, and `pnpm deploy:pin` moves the pins at release.
- **Base and helper images from `mirror.gcr.io`.** Node, Caddy, Grafana, BuildKit, binfmt and k6 come from Google's mirror of Docker Hub, and Prometheus from its publisher at `quay.io/prometheus`. Each is pinned by digest and Dependabot keeps the pins current. [`tests/conformance/no-docker-hub.test.ts`](tests/conformance/no-docker-hub.test.ts) fails on any Docker Hub reference, including a short name such as `node:26` or `tutors/reader`.
- **Local images use the published names.** `compose.yaml`, the e2e stack, CI and every guide name a local build `quay.io/tutors-sdk/tutors-<app>` with a tag that is never published (`:local`, or `:ci` in CI). Nothing local is ever pushed.

Build and run one app locally (needs Docker with BuildKit):

```bash
docker build --build-arg APP_NAME=reader -t quay.io/tutors-sdk/tutors-reader:local .
docker compose up --no-build reader proxy     # then open http://localhost:3000
pnpm check:container --image quay.io/tutors-sdk/tutors-reader:local --app reader
```

`docker compose up --build` builds and starts all of them. Setting `SVELTEKIT_ADAPTER=node` is what the Dockerfile does to switch a build from `adapter-auto` to `adapter-node`; leaving it unset keeps the Netlify build path unchanged.

The detail lives in [docs/LOCAL-CONTAINERS.md](docs/LOCAL-CONTAINERS.md) (local stack, ports, sign-in, troubleshooting) and [operate/deploy/README.md](operate/deploy/README.md) ([Base images](operate/deploy/README.md#base-images), [Registry](operate/deploy/README.md#registry), [Published images](operate/deploy/README.md#published-images), [Verifying an image](operate/deploy/README.md#verifying-an-image), Kubernetes). `operate/observability/compose.yaml` runs Prometheus and Grafana.

## Documentation

Docs live in five places. This is the index.

| Read this | When you want to |
|---|---|
| [docs/COURSE-PAGE-WALKTHROUGH.md](docs/COURSE-PAGE-WALKTHROUGH.md) | Understand how one course page gets from URL to pixels. **Start here.** |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Set up, find an issue, and know what a PR needs |
| [AGENTS.md](AGENTS.md) | Give a coding agent the repository's rules in short form (`CLAUDE.md` imports it) |
| [docs/guides/SCRIPTS.md](docs/guides/SCRIPTS.md) | Find the right root `pnpm` script: what each one does, when to run it, and whether CI does |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Look something up: every package, service and data flow, in depth |
| [The API site](https://tutors-sdk.github.io/tutors-mono-repo/) | Find a package, function, type, component or route and how to use it; generated from the code ([docs/guides/API-SITE.md](docs/guides/API-SITE.md)) |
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

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is the reference, and explains every rule below in plain words. In short:

- **Areas.** `course ← platform ← services ← ui ← apps`: code imports from its own area or one to its left ([Structure](#structure)).
- **Layers.** Inside that, the older layer rules order the packages, lowest first: foundation (no internal dependencies), core, feature, UI primitives (icon, menu, sidebar, image), UI navigators (navigation chrome, `TutorsShell`), UI components (learning objects, time views, the shared CSS), and the applications. A package imports from its own layer or one below. The three UI packages follow one direction: `ui-components → ui-navigators → ui-primitives`.
- **Seams.** Only `@tutors/realtime-supabase` drives Supabase Realtime channels, behind the `@tutors/realtime` port and its budgeted gateway. Only `@tutors/identity-sveltekit` imports Better Auth, and browser entry points cannot reach server modules or private environment variables. Browser packages reach personal data only through `@tutors/data-api` and the reader's server routes, never through the database client ([SERVER-WRITES.md](docs/guides/SERVER-WRITES.md#the-data-api-the-seam)).

`pnpm test:runway` checks all of them (`tools/config/.dependency-cruiser.cjs` and `tests/architecture/`).

That is the vertical view, which answers "what may depend on what". [docs/COURSE-PAGE-WALKTHROUGH.md](docs/COURSE-PAGE-WALKTHROUGH.md) is the horizontal view, which answers "where does this pixel come from". Most changes need the second one.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

See LICENSE file for details.

## Links

- **Documentation:** [tutors.dev](https://tutors.dev)
- **Issues:** [GitHub Issues](https://github.com/tutors-sdk/tutors-mono-repo/issues)
