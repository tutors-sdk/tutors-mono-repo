# Proposal: a repository you can climb

**Status:** discussion. Nothing has been moved.
**Date:** 25 November 2026.

This document proposes a target repository structure, and — more importantly — the **construction
sequence that justifies it**. It revises the layout in
[REPO-STRUCTURE-PROPOSAL.md](./REPO-STRUCTURE-PROPOSAL.md) and supplies the ladder that
[REPO-STRUCTURE-COURSE.md](./REPO-STRUCTURE-COURSE.md) was reaching for.

---

## 1. Why restructure

**The first view of the project names no part of it.** The root carries 54 tracked entries, up from
47 a month earlier. The layout is honest about *packaging technology* — `packages/jsr`,
`packages/svelte` — and silent about what the project actually is. `ARCHITECTURE.md` compounds it:
it opens with four subsystems that are a build-tool partition, and the real architecture, a pipeline
from a folder of markdown to a rendered course, appears around line 1334.

**The apparatus is the dominant thing in the repository and is nowhere introduced.** Two-thirds of
the hand-written code is assurance machinery rather than product. That is not wrong — it is the
project's second value proposition — but because no document presents it as a system, 38 gate
scripts and a `claims.yaml` read as clutter instead of as the point.

**The package count has outrun the design.** Thirty workspace packages, eleven of them under 150
lines. Each carries a manifest, a build step, a node in the dependency graph, and a decision every
contributor has to make about where their code belongs.

**And a new reason.** We want this repository to be teachable — the centrepiece of a course on the
technologies it uses. That turns an aesthetic preference into a test:

> A repository that can be built up in twelve comprehensible steps is a repository a newcomer can
> understand. The final structure should be exactly the one those twelve steps converge on.

This is Bertrand Meyer's *progressive opening of black boxes* applied to a repository rather than a
class library. The ladder in section 3 is the artifact; the structure in section 2 is what it
converges on. Every directory in the proposed tree is **earned** by some rung, and the converse is
the rule that keeps the tree honest: **a directory no rung earns probably should not exist.**

One decision is explicitly deferred. Retiring Deno and JSR in favour of a single npm CLI
([plan §7](./REPO_STRUCTURE_PLAN.md)) is **not** part of this work. It belongs at rung 11, after the
restructure, for two reasons: it reaches further into the repository than §7 claims — 21 files
reference `Deno.*`, including nine release scripts and two gate scripts, not the two test files §1
asserts — and distribution is the last thing a reader of this repository should have to think about.

---

## 2. The proposed structure

```
src/
  format/        the contract — imports nothing
                   model, types, course-rules, identity
  authoring/     a folder of markdown → tutors.json
                   gen, cli, create (scaffolder), validator
  reading/       tutors.json → a course site
                   static (Vento templates), reader, catalogue, course
  community/     opt-in, needs a backend
                   live, time, quiz, connect, realtime (port) + supabase (adapter)
  ui/            the design system every app shares
                   primitives, navigators, components, themes
  platform/      shared runtime glue, non-visual
                   app-config, runes, data-api, identity-sveltekit, utils/*

docs/
  architecture/  ARCHITECTURE.md, DESIGN.md, the contributor map
  guides/        MIGRATIONS, RBAC, SERVER-WRITES, WHITEBOARD, personas, release strategy
  specifications/
  course/        the ladder itself — the teaching material

tests/
  contracts/     ← etc/*.api.md
  gates/         ← scripts/checks/
  bdd/ unit/ fuzz/ e2e-stack/ performance/ security/ … (as today)

operate/
  containers/    Dockerfile, compose.yaml
  k8s/           deploy/{k8s,staging,local}
  database/      supabase/{migrations,contracts}
  observability/ grafana, prometheus
  release/       claims.yaml, deployed.json, openvex.json, slo.yaml, SOP.md

tools/
  build/         vite, svelte, eslint, knip, stryker, vitest configs
  scripts/       generators and release tooling (the non-gate half of scripts/)
  patches/
```

Root keeps about ten files — `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `README.md`,
`LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, plus `deno.json`
and `deno.lock` until the deferred migration removes them. **Sixteen root entries, down from 54.**

### Where today's directories land

| Today | Goes to |
|---|---|
| `apps/reader`, `apps/catalogue` | `src/reading/` |
| `apps/live`, `apps/time` | `src/community/` |
| `apps/validator` | `src/authoring/` |
| `packages/jsr/{model,types,course-rules,identity}` | `src/format/` |
| `packages/jsr/{gen,tutors,tutors-cli,create}` | `src/authoring/` |
| `packages/jsr/tutors-lite` | `src/reading/static` |
| `packages/jsr/{realtime,time}` | `src/community/` |
| `packages/svelte/{ui-primitives,ui-navigators,ui-components,themes}` | `src/ui/` |
| `packages/svelte/{community,connect,quiz,realtime-supabase}` | `src/community/` |
| `packages/svelte/course` | `src/reading/` |
| `packages/svelte/{app-config,runes,data-api,identity-sveltekit,utils/*}` | `src/platform/` |
| `etc/*.api.md` | `tests/contracts/` |
| `scripts/checks/` (38 files) | `tests/gates/` |
| `scripts/*.ts`, `scripts/release/` | `tools/scripts/` |
| `deploy/`, `observability/`, `supabase/`, `release/` | `operate/` |
| `Dockerfile`, `compose.yaml` | `operate/containers/` |
| `guides/` | `docs/guides/`, `docs/specifications/` |
| `proposal.md`, `ARCHITECTURE.md`, `DESIGN.md` | `docs/architecture/` |
| `vitest.*.config.ts`, `stryker.*`, `eslint`, `knip` | `tools/build/` |
| `patches/` | `tools/patches/` |

### Three things to delete rather than move

- **`services/party`** — PartyKit, abandoned when quiz live moved to Supabase channels. It has no
  home because it has no purpose.
- **`graphify-out/`** (at root and inside `packages/`) and **`reports/`** — generated output that
  should be gitignored, not tracked.

### Three departures from REPO-STRUCTURE-PROPOSAL.md

**`ui/` and `platform/` are new, and they fix a real break.** The earlier proposal files the shared
UI packages under `src/reading/`, but `live`, `time` and `catalogue` all import them — so
`community` would depend on `reading`, against the pipeline arrow the layout exists to express.
Pulling the design system and the runtime glue out as peers keeps every arrow pointing one way:
`format ← platform ← ui ← {reading, community}`, with `authoring → format` only. This is also where
the eleven sub-150-line packages consolidate; the move and the merge are the same commit.

**The static renderer is `reading`, not `authoring`.** Filing `tutors-lite` under the CLI because it
runs on the author's machine classifies it by *runtime moment* rather than by *pipeline position*,
and hides the best structural fact in the repository: there are **two independent readers of one
format**, which is the entire reason the format exists.

**`etc/` gets a home and the gates move.** `tests/contracts/` for the API snapshots, `tests/gates/`
for `scripts/checks/`. This answers the earlier proposal's open question 1 in the affirmative and
leaves `tools/scripts/` as generators and release tooling rather than enforcement.

---

## 3. The ladder

Twelve rungs. Each is a working system. Each earns its place in the tree.

| Rung | | Earns |
|---|---|---|
| 0 | A course is a folder | `src/authoring/`, `tests/` |
| 1 | A course you can look at | `src/reading/static/` |
| 2 | Two programs that must agree | `src/format/`, `docs/`, `tests/contracts/` |
| 3 | A real reading experience | *grows* `src/reading/reader/` |
| 4 | Many packages, one direction | `src/ui/`, `src/platform/`, `tools/build/` |
| 5 | A server of your own | *grows* `src/reading/reader/`, `src/platform/` |
| 6 | State that outlives the page | `operate/database/` |
| 7 | Many users at once | `src/community/` |
| 8 | More than one app | *grows* `src/community/`, `src/reading/` |
| 9 | Claims you can check | *grows* `tests/`, `tests/gates/` |
| 10 | Shipping it | `operate/{containers,k8s,release,observability}/` |
| 11 | Distribution | *completes* `src/authoring/cli/` |

### Rung 0 — A course is a folder

- **Rationale** · content belongs to the author, in plain files no tool is needed to read. Convention over configuration.
- **Capability** · walk a directory tree, read frontmatter, emit `tutors.json` — plus one EARS rule proving it does
- **Learning objects** · `course`, `topic`, `tutorial`, `note`
- **Folders** · `src/authoring/`, `tests/`
- **Stack** · TypeScript, Node (`node:fs`, `node:path`), front-matter, js-yaml · Vitest, Gherkin

### Rung 1 — A course you can look at

- **Rationale** · the JSON is not the product, a site is. And a course carries files, not only text.
- **Capability** · render `tutors.json` to static HTML; copy and link the assets it references
- **Learning objects** · `talk`, `lab`
- **Folders** · `src/reading/static/`
- **Stack** · Vento templates, marp-core, CSS — still no framework, no build step

### Rung 2 — Two programs that must agree

- **Rationale** · authoring and reading agree about a JSON shape *by accident*. Turn the accident into a contract.
- **Capability** · one typed model imported by both ends; frontmatter validated; the first generated API surface report
- **Learning objects** · `panelvideo`, `paneltalk`, `panelnote` — display intent enters the format
- **Folders** · `src/format/`, `docs/`, `tests/contracts/`
- **Stack** · TypeScript types as contract, zod, ajv/JSON Schema, `api-surface.ts`

### Rung 3 — A real reading experience

- **Rationale** · static HTML cannot do navigation, state or theming — and a *second* reader of one format is what proves the format was worth having
- **Capability** · a SvelteKit app over the same `tutors.json`: routing, components, reactive state, themes
- **Learning objects** · `unit`, `side`
- **Folders** · *grows* `src/reading/reader/`
- **Stack** · SvelteKit, Svelte 5 runes, Vite, Tailwind, Skeleton, Iconify

### Rung 4 — Many packages, one direction

- **Rationale** · extracting shared parts creates the risk of cycles; layering has to be enforced, not intended
- **Capability** · a pnpm workspace of many packages, an enforced layer order, dead-code detection
- **Learning objects** · `web`, `github`, `archive`
- **Folders** · `src/ui/`, `src/platform/`, `tools/build/`
- **Stack** · pnpm workspaces, dependency-cruiser, knip, ESLint, Prettier, Vite library builds

### Rung 5 — A server of your own

- **Rationale** · some things cannot happen in the browser. The first trust boundary.
- **Capability** · server routes; environment read at runtime, not baked at build; secrets that reach neither a bundle nor a layer
- **Learning objects** · `notebook`, `quiz` *(self-marked, client-side)*
- **Folders** · *grows* `src/reading/reader/` and `src/platform/app-config`
- **Stack** · SvelteKit server routes, dynamic env, zod, DOMPurify

### Rung 6 — State that outlives the page

- **Rationale** · every learning object so far was a read-only artifact; persistence changes what the format can express
- **Capability** · a relational schema, row-level security, forward-only migrations tested against a real engine
- **Learning objects** · `whiteboard`
- **Folders** · `operate/database/`
- **Stack** · Supabase/Postgres, RLS policies, SQL migrations, PGlite

### Rung 7 — Many users at once

- **Rationale** · shared state is a different problem from stored state — and the transport must be replaceable, which is what a port is for
- **Capability** · realtime channels behind a port with a Supabase adapter; presence
- **Learning objects** · `quiz` *revisited* — live and shared
- **Folders** · `src/community/`
- **Stack** · Supabase Realtime channels, port + adapter, presence service

### Rung 8 — More than one app

- **Rationale** · four apps raise questions one app never asks: no app imports another, discovery precedes reading, analytics is its own concern
- **Capability** · a multi-app workspace over a shared kit; discovery and analytics as separate deployables
- **Learning objects** · —
- **Folders** · *grows* `src/community/` (time) and `src/reading/` (catalogue)
- **Stack** · SvelteKit multi-app, Supabase views, OpenTelemetry, Prometheus client

### Rung 9 — Claims you can check

- **Rationale** · the project's second value proposition. Two-thirds of the code lives here, and it has been present since rung 0 — this is where it becomes a *system*.
- **Capability** · tiers each owning one failure class; ratchets that may only shrink; mutation floors; a requirement traceable from English to a failing test
- **Learning objects** · —
- **Folders** · *grows* `tests/` (behaviour, properties, system) and `tests/gates/`
- **Stack** · Vitest, Gherkin/EARS, fast-check, Stryker, Playwright, axe-core, Lighthouse, coverage floors

### Rung 10 — Shipping it

- **Rationale** · a build that works on your laptop is not a product — and the deployment story has to match where users actually are
- **Capability** · one required CI gate; reproducible images; signed artifacts; release claims judged against production
- **Learning objects** · —
- **Folders** · `operate/containers/`, `operate/k8s/`, `operate/release/`, `operate/observability/`
- **Stack** · GitHub Actions, Docker, kustomize, Netlify, cosign, SLSA provenance, SBOM, OpenVEX, CodeQL, Scorecard

### Rung 11 — Distribution

- **Rationale** · the first directory is the last one finished. An author wants one command, versioned, with no checkout.
- **Capability** · one program with subcommands, a single version source, compiled per-target binaries, publishing
- **Learning objects** · —
- **Folders** · *completes* `src/authoring/cli/`
- **Stack** · compiled binaries per target, npm/JSR publishing, semver, release-please

### Two properties worth preserving as constraints

**Rungs 0–5 need no account, no secret and no backend.** A laptop with Node is enough for half the
climb; rung 6 is the first hard logistical dependency. Anything that pulls a backend requirement
earlier should be resisted.

**Assurance is present from rung 0, not added at rung 9.** Rung 0 carries one EARS rule and one
feature file; every rung carries assurance proportionate to what it introduces. Rung 9 *deepens* a
system the climber has lived inside since the first fifty lines. A ladder that defers testing
teaches the inverse of how this project actually works.

---

## 4. The learning-object sequence

The format grows with the system. A learning object type is introduced at the rung that first
affords it — or, where it could have arrived earlier, at the rung where it is best taught. The gap
between those two is itself informative: **the format is mostly cheap; the cost is all in the system
around it.**

| # | Type | Rung | Could land at |
|---|---|---|---|
| 1 | `course` | 0 | 0 |
| 2 | `topic` | 0 | 0 |
| 3 | `tutorial` | 0 | 0 |
| 4 | `note` | 0 | 0 |
| 5 | `talk` | 1 | 1 |
| 6 | `lab` | 1 | 1 |
| 7 | `panelvideo` | 2 | 1 |
| 8 | `paneltalk` | 2 | 1 |
| 9 | `panelnote` | 2 | 1 |
| 10 | `unit` | 3 | 0 |
| 11 | `side` | 3 | 0 |
| 12 | `web` | 4 | 0 |
| 13 | `github` | 4 | 0 |
| 14 | `archive` | 4 | 1 |
| 15 | `notebook` | 5 | 1 |
| 16 | `quiz` | 5 | 1 |
| 17 | `whiteboard` | 6 | 6 |
| — | `quiz` *revisited* | 7 | 7 |

Rung 0 is four types and zero binary handling — a generator that walks a tree of `.md` and emits
JSON, which is genuinely about fifty lines. **Rung 0 is text; rung 1 is text plus the files it
references**, and that boundary is what rung 1 is for.

`quiz` is the only type the ladder visits twice: simple and client-side at rung 5, reopened as the
live shared quiz at rung 7. It demonstrates that a format type can outlive a change in its
implementation, which makes it a natural capstone.

Two of the model's nineteen types are unplaced. `book` sits naturally at rung 1 beside `lab`, and
`podcast` at rung 2 beside the panel variants — or both are left out, and adding them becomes a lab
exercise.

---

## 5. Open questions

1. **Is the ladder derived or cut annually?** Twelve buildable rungs will rot against a moving
   repository. Deriving them from `main` by manifest and script keeps them true but is expensive to
   build; cutting one ladder per annual release — `course/2027/rung-00..11` from a release tag — is
   cheaper and probably sufficient, since modules run annually.
2. **Does the ladder live in this repository or its own?** In-repo keeps its file references honest
   but adds a dozen branches to a repository already criticised for its surface area. Out-of-repo
   keeps the surface down but guarantees drift.
3. **Is a rung a subset of the real code, or a simpler reimplementation of it?** A fifty-line
   generator is the latter, and is a different kind of artifact from a filtered workspace.
4. **Should the structure be gated?** The root grew from 47 entries to 54 in a month. A check in
   `tests/gates/` asserting *no directory exceeds seven entries and nothing is more than three
   deep*, baselined at the current counts, would behave exactly like the nine ratchets the repo
   already runs — and would make approachability a checkable claim rather than an intention.
5. **Where does the create-wizard leak go?** The reader imports `tutors-create` for the web Create
   wizard, so `reading` depends on `authoring`, against the pipeline arrow. Either the scaffolding
   logic moves to `format/`, or the exception is documented and taught deliberately at the rung
   where it appears.
