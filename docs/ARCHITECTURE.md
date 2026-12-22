# Architecture

How the Tutors repository is laid out, what may depend on what, and how course content, student data,
Realtime messages and identity move through it.

This is the vertical view: which code may use which. [COURSE-PAGE-WALKTHROUGH.md](COURSE-PAGE-WALKTHROUGH.md)
is the horizontal view, one course page from URL to screen, and most changes need that one first.
Everything below describes `main` as it is. `tests/architecture/architecture-doc.test.ts` fails when a
package, path or rule named here stops existing, or when a package or rule exists that is not named here.

## Contents

1. [The shape](#the-shape)
2. [The areas](#the-areas)
3. [Every package](#every-package)
4. [The apps and what they compose](#the-apps-and-what-they-compose)
5. [How data flows](#how-data-flows)
6. [Where the boundaries are enforced](#where-the-boundaries-are-enforced)
7. [The root folders](#the-root-folders)
8. [Where to start](#where-to-start)
9. [Where this is going](#where-this-is-going)

## The shape

Product code lives in five areas under `src/`. Each area is a folder of pnpm workspace packages, and one
rule keeps them apart:

```
course ← platform ← services ← ui ← apps
```

Code may import from its own area or from an area to its left, never from one to its right. The
arrow reads "is used by": `src/course` is used by everything and uses nothing outside itself; `src/apps`
uses everything and nothing uses it. dependency-cruiser checks the rule on every pull request
(`pnpm test:runway`, [below](#where-the-boundaries-are-enforced)).

```mermaid
flowchart TB
  subgraph apps["src/apps: what people run"]
    appReader["reader"]
    appCatalogue["catalogue"]
    appLive["live"]
    appTime["time"]
    appValidator["validator"]
    appCli["cli: the tutors program"]
  end
  areaUi["src/ui: Svelte components and styles"]
  areaServices["src/services: behaviour and integrations"]
  areaPlatform["src/platform: what every app needs"]
  areaCourse["src/course: what a course is"]

  appReader & appCatalogue & appLive & appTime & appValidator --> areaUi
  areaUi --> areaServices --> areaPlatform --> areaCourse
  appReader & appCatalogue & appLive & appTime & appValidator --> areaServices
  appCli --> areaCourse
  areaServices -. "known exception: course reads icons from themes" .-> areaUi
  areaPlatform -. "known exceptions: the rbac lock store" .-> areaServices
```

A solid arrow is "may import from" (and, because the rule is transitive, so is every area further down).
The web apps compose packages from every area; the CLI composes only `src/course`. The two dotted arrows
are the three imports that broke the rule on the day it arrived; they are listed in
[the baseline](#known-violation-baselines) until they are fixed.

Around `src/` sit the folders that build, test, run and describe it: `tools/`, `operate/`, `tests/`,
`reports/`, `release/` and `docs/` ([The root folders](#the-root-folders)).

Some things hold across the whole tree:

- **Folders and package names differ.** `src/ui/navigation` is `@tutors/ui-navigators`. The tables below
  give both; the package name is what you import and what you pass to `pnpm --filter`. Aligning them is
  [#233](https://github.com/tutors-sdk/tutors-mono-repo/issues/233).
- **No build step for libraries.** Each package exports its TypeScript and Svelte source, and the apps
  compile it with their own code. An edit in a package shows up in `pnpm dev` straight away.
- **Workspaces can nest.** `src/course/generator/tutors`, `src/services/community/realtime` and
  `src/apps/cli/npm/tutors` are packages of their own inside another package's folder.
  `pnpm-workspace.yaml` lists the globs.
- **Nothing here is published as a library.** Every package is private except the `tutors` program
  (`src/apps/cli/npm/tutors`), which goes to npm. The libraries once published to JSR get no new
  versions; `tools/jsr-forward` keeps old `jsr:@tutors/...` build commands working.

## The areas

| Area | What belongs here | May import from | README |
| --- | --- | --- | --- |
| `src/course` | What a course is and the tools that make one: the shared types, the course model, the course checks, the generators, the scaffolder and the quiz format. Nothing here knows about a browser, Svelte or a database. | `src/course` only | [src/course/README.md](../src/course/README.md) |
| `src/platform` | What every app needs and no feature owns: build and environment configuration, identity contracts, logging, metrics, translations, access rules, shared Svelte state and runtime seams. | `src/course`, `src/platform` | [src/platform/README.md](../src/platform/README.md) |
| `src/services` | Behaviour and integrations: loading a course, the data API, time tracking, presence and Realtime, sign-in. This is where Supabase, Better Auth and `fetch` are reached. | `src/course`, `src/platform`, `src/services` | [src/services/README.md](../src/services/README.md) |
| `src/ui` | Svelte components, themes and styles. Inside it a second, finer order holds: `components → navigation → primitives`. | every area but `src/apps` | [src/ui/README.md](../src/ui/README.md) |
| `src/apps` | What people run: five SvelteKit apps and the `tutors` command-line program. Apps never import from each other. | every area | [src/apps/README.md](../src/apps/README.md) |

**Where does new code go?** In the leftmost area that can hold it. A type every app shares goes in
`src/course/types`; a helper that needs Svelte state goes in `src/platform` or further right; anything
that talks to Supabase goes in `src/services` or an app's server code. If a package would need to import
to its right, the dependency is the wrong way round: pass the thing in instead (a parameter, a callback, a
port the app fills).

How code reaches the outside world (Supabase, Better Auth, the file system) through ports and adapters that fit these areas is proposed in [PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md), a design awaiting approval.

## Every package

32 workspace packages, by area. "Used by" lists the packages and apps that import it in product code
(tests aside).

### src/course

| Package | Path | What it does | Used by |
| --- | --- | --- | --- |
| `@tutors/tutors-types` | `src/course/types` | The vocabulary every area shares: learning-object kinds, icons, events, table rows, the `tutors.json` schema and three service ports. Imports nothing at all ([SHARED-TYPES.md](guides/SHARED-TYPES.md)) | No product code yet; the contract tests read its schema |
| `@tutors/tutors-model-lib` | `src/course/model` | The course tree: learning-object types, tree building and traversal, search, markdown helpers | the generator library, course rules, runes, course, community, connect, rbac, themes, the three UI packages, reader, live |
| `@tutors/course-rules` | `src/course/rules` | The course checks behind `tutors validate`, the validator app and the reader's create wizard. Reads a course only through its `FileSystemPort` | creation, quiz, course, ui-components, reader, validator |
| `@tutors/tutors-gen-lib` | `src/course/generator` | Turns a course folder into a course: reads the folder, builds the tree, writes `tutors.json` or a static site | `@tutors/tutors`, `@tutors/tutors-lite` |
| `@tutors/tutors` | `src/course/generator/tutors` | The generator that writes `json/tutors.json` for the reader (`tutors build`) | the CLI |
| `@tutors/tutors-lite` | `src/course/generator/tutors-lite` | The generator that writes `html/`, a website of its own (`tutors website`) | the CLI |
| `@tutors/tutors-create` | `src/course/creation` | The course scaffolder and editor: `tutors create`, `import`, `rewire` and `validate` on a disk folder | the CLI, reader (the create wizard) |
| `@tutors/quiz` | `src/course/quiz` | Scores quiz answers, and re-exports the quiz format `@tutors/course-rules` owns | ui-components |

### src/platform

| Package | Path | What it does | Used by |
| --- | --- | --- | --- |
| `@tutors/app-config` | `src/platform/app-config` | Shared Vite and SvelteKit options (`createViteConfig`, which points every app at the root `.env`) and the environment contract `pnpm check:env` holds the code to | all five web apps |
| `@tutors/identity` | `src/platform/identity` | The identity contracts: `Actor`, `SessionPort`, `IdentityClient`. No framework, database or provider imports | identity-sveltekit, connect, reader |
| `@tutors/i18n` | `src/platform/i18n` | Translations in six locales, and the locale cookie | the three UI packages, tour, all five web apps |
| `@tutors/logger` | `src/platform/logger` | Structured logging, transports, the server request logger and process logging | most services and UI packages, all five web apps |
| `@tutors/metrics` | `src/platform/metrics` | The Prometheus registry, request middleware and `/metrics` | all five web apps |
| `@tutors/privacy` | `src/platform/privacy` | Consent types and the data inventory | No product code yet |
| `@tutors/rbac` | `src/platform/rbac` | Roles from `enrollment.yaml` and content locking ([RBAC.md](guides/RBAC.md)) | connect, ui-navigators, ui-components, reader |
| `@tutors/runes` | `src/platform/runes` | Svelte 5 state shared across packages (the current course, learning object, lab step) | most services and UI packages, every web app but time |
| `@tutors/runtime` | `src/platform/runtime` | Server runtime seams: the clock (with its `HARNESS_NOW` override) and the `/version` endpoint | course, all five web apps |

### src/services

| Package | Path | What it does | Used by |
| --- | --- | --- | --- |
| `@tutors/course` | `src/services/course` | Fetches `tutors.json` from a course host, decorates and caches the tree, loads labs and renders markdown | ui-navigators, ui-components, reader, live, validator |
| `@tutors/data-api` | `src/services/data` | The typed contract between browser code and the reader's `/api` routes, and its one client, `dataApi` ([SERVER-WRITES.md](guides/SERVER-WRITES.md)) | community, connect, rbac, ui-components, reader |
| `@tutors/tutors-time-lib` | `src/services/time` | Time-tracking models and calendar and lab pivots, and the `TutorsTimeSource` that loads a course's time rows | data-api, ui-components, reader, time |
| `@tutors/community` | `src/services/community` | Analytics, presence, the Live feed, the catalogue, the browser's anon Supabase client and the tab's Realtime gateway | connect, rbac, themes, ui-navigators, ui-components, reader, catalogue, live, time |
| `@tutors/realtime` | `src/services/community/realtime` | The Realtime port: topics, the adapter contract, an offline adapter and the budgeted gateway. Imports nothing | community, realtime-supabase |
| `@tutors/realtime-supabase` | `src/services/community/realtime-supabase` | The Supabase adapter for `@tutors/realtime`; the only code that opens a Supabase channel | community |
| `@tutors/connect` | `src/services/identity/connect` | The signed-in learner in the browser: profile, course visits, sign-in and sign-out through an injected `IdentityClient` | ui-navigators, ui-components, reader |
| `@tutors/identity-sveltekit` | `src/services/identity/sveltekit` | The Better Auth adapter: `/server` resolves `locals.actor`, `/client` signs in and out. The only package that imports Better Auth | reader |
| `@tutors/feedback` | `src/services/feedback` | Lecturer feedback on lab steps: annotations for one student, explanations for everyone, the `/api/feedback` handler and its store | insights, ui-components, reader |
| `@tutors/insights` | `src/services/insights` | Learning insights in Tutors Time, read-only over stored help requests and feedback: the arithmetic, the read and the `/api/insights` answer | reader, time |

### src/ui

| Package | Path | What it does | Used by |
| --- | --- | --- | --- |
| `@tutors/ui-primitives` | `src/ui/primitives` | Leaf components: icon, image, menu, sidebar, toasts. Takes users and permissions as props, never from a data package | ui-navigators, ui-components, all five web apps |
| `@tutors/ui-navigators` | `src/ui/navigation` | Navigation chrome: the navigators, footer and `TutorsShell` | ui-components, all five web apps |
| `@tutors/ui-components` | `src/ui/components` | Cards, learning-object views, time views, the validator's views and the shared `styles.css` | all five web apps |
| `@tutors/themes` | `src/ui/themes` | The theme service, the Tutors Paper tokens ([DESIGN.md](DESIGN.md)), the other themes, icon sets and card styles | course, the three UI packages, all five web apps |
| `@tutors/a11y` | `src/ui/accessibility` | Accessibility utilities: reduced motion, focus trapping, screen-reader announcements | the three UI packages |
| `@tutors/tour` | `src/ui/tours` | Guided product tours | ui-primitives, ui-navigators |

### src/apps

| Package | Path | What it is | Dev port |
| --- | --- | --- | --- |
| `tutors-reader` | `src/apps/reader` | The course reader at tutors.dev, and for now the host of the data API and sign-in | 5173 |
| `tutors-live` | `src/apps/live` | Tutors Live: who is studying which course, as it happens | 5174 |
| `tutors-catalogue` | `src/apps/catalogue` | The catalogue of published courses | 5175 |
| `tutors-time` | `src/apps/time` | Tutors Time: student activity and time-tracking dashboards | 5176 |
| `tutors-validator` | `src/apps/validator` | Checks a published course, or a course folder as a ZIP, in the browser | 5177 |
| `@tutors/tutors-cli` | `src/apps/cli` | The `tutors` program: `build`, `website`, `validate`, `import`, `rewire`, `create` | |
| `tutors` | `src/apps/cli/npm/tutors` | The npm package that bundles the program (`npx tutors`); release builds also ship it as single executables | |

## The apps and what they compose

An app is the only place where packages from every area meet, so each app is a composition root: its
`hooks.server.ts`, `hooks.client.ts` and root layout decide which adapter, source and transport the
packages below it use. All five web apps share the same server hook chain (the request logger from
`@tutors/logger` first, then `metricsHandle` from `@tutors/metrics`), answer `/healthz`, `/metrics` and
`/version`, read the root `.env` through `@tutors/app-config`, and deploy to Netlify by default or as a
container with `SVELTEKIT_ADAPTER=node` ([LOCAL-CONTAINERS.md](LOCAL-CONTAINERS.md),
[operate/deploy/README.md](../operate/deploy/README.md)).

| App | Composes | Wires up |
| --- | --- | --- |
| reader | every UI package; `@tutors/course`, `@tutors/community`, `@tutors/connect`, `@tutors/data-api`, `@tutors/tutors-time-lib`, `@tutors/rbac`; `@tutors/identity-sveltekit` and `@tutors/identity`; `@tutors/course-rules` and `@tutors/tutors-create` for the create wizard | Sign-in (`createIdentityHandle` in `hooks.server.ts`, `createIdentityClient` in the root layout); the data API's routes under `src/apps/reader/src/routes/api` with the service-role client in `src/apps/reader/src/lib/server/api/service-client.ts`; the time source (`readerTimeSource("")` in `hooks.client.ts`); the course-not-found handlers; the error log transport |
| live | the UI packages, `@tutors/course`, `@tutors/community` | The Realtime gateway through `@tutors/community`; Live's watcher registration and the stored-activity fallback |
| catalogue | the UI packages, `@tutors/community` | Public reads of the course list and student count through the anon client |
| time | the UI packages, `@tutors/community`, `@tutors/tutors-time-lib` | A `readerTimeSource` pointed at `PUBLIC_READER_URL` (`src/apps/time/src/lib/time-source.ts`), so it reads the reader's `/api/time` with the reader's session; it has no database key and no sign-in of its own |
| validator | the UI packages, `@tutors/course`, `@tutors/course-rules` | A web worker that runs the course rules over a published course or a ZIP (`src/apps/validator/src/lib/worker.ts`); no Supabase, no sign-in |
| cli | `@tutors/tutors`, `@tutors/tutors-lite`, `@tutors/tutors-create` | `src/apps/cli/main.ts` and `src/apps/cli/src/commands.ts` dispatch each subcommand to its package; `src/apps/cli/targets.json` names the single-executable targets |

Four of the web apps (reader, catalogue, live, time) are published as container images and have
Kubernetes overlays in `operate/deploy/k8s`; the validator builds as a container locally (`compose.yaml`)
and in CI's container smoke, but deploys only to Netlify.

## How data flows

### Course content: generator → tutors.json → reader

```mermaid
flowchart LR
  folder["course folder: markdown, YAML, assets"] --> gen["@tutors/tutors-gen-lib"]
  gen --> json["json/tutors.json via tutors build"]
  gen --> html["html/ via tutors website"]
  json --> host["any static host, e.g. Netlify"]
  host -- "fetch tutors.json" --> course["@tutors/course"]
  course --> runes["@tutors/runes state"] --> views["@tutors/ui-components"] --> reader["reader routes"]
  folder -. "same checks" .-> rules["@tutors/course-rules"]
```

1. A lecturer writes a course as a folder of markdown, YAML and assets. `tutors validate`
   (`@tutors/course-rules` through `@tutors/tutors-create`) checks it; the validator app runs the same rules
   in a browser, and the reader's create wizard on a course in memory. The rules never touch a disk
   themselves: each shell hands them a `FileSystemPort` (`src/course/rules/src/ports.ts`).
2. `tutors build` (`src/course/generator/tutors/main.ts`) reads the folder with `@tutors/tutors-gen-lib` and
   writes `json/tutors.json` plus the files it refers to. `tutors website`
   (`src/course/generator/tutors-lite/main.ts`) writes a self-contained site to `html/` instead. The shape
   of `tutors.json` is `TUTORS_JSON_SCHEMA` in `@tutors/tutors-types`, and `pnpm check:generator-diff` fails
   on a change to generated output that `tests/generator/claims.yaml` does not claim.
3. The course is published to any static host. The reader's URL names the host: `/course/<id>` fetches
   `https://<id>.netlify.app/tutors.json`, and an id with a dot or a port (`localhost:8080`) is used as the
   host itself.
4. `@tutors/course` (`src/services/course/src/course/services/course.svelte.ts`) fetches the file in the
   browser, decorates the tree with `@tutors/tutors-model-lib`, caches it and sets the shared state in
   `@tutors/runes`. The reader's routes render it with `@tutors/ui-components`.
   [COURSE-PAGE-WALKTHROUGH.md](COURSE-PAGE-WALKTHROUGH.md) follows this step file by file.

No server and no database is involved: a reader in anonymous mode (`PUBLIC_ANON_MODE=TRUE`) shows any
published course.

### Student data: browser → the reader's server routes → Supabase

```mermaid
flowchart LR
  browser["browser code in any package"] -- "dataApi, same origin, session cookie" --> routes["reader: src/routes/api/*"]
  routes -- "locals.actor checked first" --> client["service-role client"]
  client --> db[("Supabase Postgres")]
  timeapp["time app"] -- "GET /api/time with the reader's cookie" --> routes
  browser -- "anon key: public reads only" --> db
```

Supabase cannot tell one browser from another (every browser request arrives as `anon`), so anything
personal goes through the reader's server:

- Browser code calls `dataApi` from `@tutors/data-api` (`src/services/data/src/client.ts`), a same-origin
  `fetch` that sends the session cookie. In anonymous mode it calls nothing.
- The reader's routes under `src/apps/reader/src/routes/api/` (analytics, me, profile, presence, locks,
  whiteboard, course visits, time, Live activity) read who is calling from `locals.actor`, never from the
  body, decide what that actor may do in `src/apps/reader/src/lib/server/api/authorization.ts`, and reach
  Supabase with the service-role key through `src/apps/reader/src/lib/server/api/service-client.ts`.
  Without the key they answer 503.
- Browser code may still read public tables (the course list, presence a student chose to share, content
  locks) and insert error reports with the anon key, through the one anon client factory,
  `src/services/community/src/utils/supabase-client.ts`.
- The time app has no key: it reads `GET /api/time/<courseId>` from the reader with the reader's cookie.

The route table, who may call each one, and the debt the service-role key carries are in
[SERVER-WRITES.md](guides/SERVER-WRITES.md). Schema changes are SQL files in `operate/supabase/migrations`,
written to the rules in [MIGRATIONS.md](guides/MIGRATIONS.md).

### Realtime: the port and its adapter

Realtime is the one integration already behind a finished port:

- `@tutors/realtime` (`src/services/community/realtime`) is the port. It defines topics (`topics`), the
  `RealtimeAdapter` an adapter implements, an `offlineAdapter`, and `createRealtimeGateway`. It imports
  nothing.
- `@tutors/realtime-supabase` is the adapter for Supabase Realtime broadcast channels, and the only code
  that calls `.channel()`.
- `@tutors/community` builds the tab's one gateway in `src/services/community/src/services/realtime.ts`,
  choosing the Supabase adapter or the offline one from the environment.

The gateway keeps a tab within its budget (10 broadcasts a second, 3 joined channels), leaves a failing
channel and rejoins it after a full-jitter exponential backoff (1 s doubling to 30 s), and counts what each
topic sends, receives, drops and refuses. Topic names come from `topics`, so they change in one place.

```typescript
import { topics } from "@tutors/realtime";
import { realtime } from "./realtime.ts";

// Publish without joining: one HTTP request, delivered only to the topic's subscribers
realtime.publish(topics.courseActivity(courseId), "lo-event", loRecord);

// Join (Tutors Live only); the gateway shares the channel if this tab already joined it
const subscription = realtime.subscribe(topics.courseActivity(courseId), {
  events: ["lo-event"],
  onMessage: (event, payload) => {
    // Handle presence update
  }
});

subscription.send("lo-event", loRecord); // false while the link is degraded or the budget is spent
await subscription.close();
```

Readers never join a course channel: a course channel delivers every student's page view to every other
student, so its cost grows with the square of the class. While activity sharing is enabled, the reader
stores each page view in `tutors-connect-latest` (through `POST /api/presence`), updates its own activity
locally, sends the page view to its own server (`POST /api/live/activity`), and reads the course online
list from `tutors-connect-latest` (rows from the last 5 minutes) on entry and every 60 seconds while the
tab is visible. The browser broadcasts nothing; the reader's server publishes to Tutors Live within a daily
budget (below). Tutors Live's course page is the only subscriber to a course channel, and its landing page
the only subscriber to the platform-wide feed, each only while mounted.

The one exception is the whiteboard editor, `src/apps/reader/static/excalidraw-editor.html`: a static page
cannot import workspace packages, so it opens its own `wb:{roomId}` channel and carries the same event cap
and jittered rejoin inline until phase 4 ([#477](https://github.com/tutors-sdk/tutors-mono-repo/issues/477))
routes it through the parent ([WHITEBOARD.md](guides/WHITEBOARD.md)).
`tests/architecture/realtime-boundary.test.ts` fails on any other file that opens a channel.

#### Tutors Live's daily budget

Supabase bills one Realtime message per send plus one per subscriber it is delivered to. The daily budget is 160k messages: 120k for Tutors Live, 30k for whiteboards and presence, 10k headroom. Live's share is enforced in the database by `operate/supabase/migrations/20261016_realtime_live_budget.sql`:

- Each Tutors Live tab calls `realtime_watch(topic, watcher)` when it opens the platform feed or a course page and every 60 seconds after; a watcher not heard from for 90 seconds no longer counts.
- For each page view of a signed-in student (the route answers 401 without a session, publishes the event under the session's login, name and avatar, and answers 429 with `Retry-After` past 60 events a minute from one login; that count is kept in each reader process, `src/apps/reader/src/lib/server/api/rate-limit.ts`, so with several pods a login can reach 60 a minute on each), the reader's server (`src/apps/reader/src/routes/api/live/activity`, logic in `@tutors/community/services/live-activity.server.ts`) calls `realtime_claim_live_publish(course_id)` with its service_role key (only service_role may execute it, `20261216000100_revoke_anon_live_budget_claim.sql`), which returns the topics to publish to and charges them (1 + watchers each) to today's `realtime_budget` row. Topics nobody watches cost nothing. From 70% of the day's budget only the course feed is published (the platform feed carries every course and costs most); from 90% nothing is, and Live reads stored activity from `tutors-connect-latest` every 60 seconds instead. If the claim fails (the migration not applied, the database unreachable) the server publishes nothing.
- The day is the UTC day. The server publishes each event as it arrives, with the public anon key; batching events over a few seconds needs state that outlives a request, which the reader's Netlify functions do not keep, so it waits for the reader to run as one long-lived server on OpenShift. Private topics, and with them a key Live tabs cannot share, follow in phase 4 (#477).

Operator steps, in order:

1. Apply the migration to the Supabase project (SQL editor, or `supabase db push`). Until it is applied the new reader publishes nothing to Live, and Live reads stored activity every 60 seconds.
2. Deploy the reader and Tutors Live. Readers still on the previous release keep broadcasting from the browser until they reload; Live accepts those events too.

Read today's spend, and change the budget or the thresholds:

```sql
select * from realtime_budget order by day desc limit 7;
select * from realtime_settings;
update realtime_settings set live_daily_budget = 150000;           -- messages a day for Live
update realtime_settings set slow_at = 0.7, pause_at = 0.9;        -- fractions of the budget
update realtime_settings set live_daily_budget = 0;                -- stop publishing to Live until raised again
```

#### Help requests

A signed-in student can say they are stuck, need a hint or need the lecturer from a lab step; an educator of the course (its published `enrollment.educators`) acknowledges, answers a hint or resolves. The domain, the use cases and the Supabase adapters are `@tutors/community/assistance` (`src/services/community/src/assistance`); the reader's server composes them in `src/apps/reader/src/lib/server/assistance.ts` behind three routes, which only the reader's own pages may call:

- `POST /api/assistance` takes `{ action, ... }` (`request`, `acknowledge`, `answer-hint`, `resolve`, `withdraw`) and runs it as the signed-in actor;
- `GET /api/assistance?courseId=` answers the course's queue, with waiting time and escalation from the clock, to an educator of the course only;
- `GET /api/assistance/mine?courseId=` answers the signed-in student's own live request.

The server reads a course's `tutors.json` only from its Netlify site (`https://<id>.netlify.app`, redirects not followed), so a course id cannot point it at another host; a private course (`auth` 1 or more with a whitelist) takes requests only from its whitelist and educators, and a course it cannot read takes none.

Requests live in `assistance_requests` (`operate/supabase/migrations/20261216001000_assistance_requests.sql`), with RLS on and no policy, so the reader's server reaches them with `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`; without it the routes answer 503. A learner has one live request per course (a partial unique index); a request still live after 4 hours withdraws itself when the queue is next read. After each change the server calls `realtime_claim_assistance_publish(course_id)` and, while a Live tab watches `topics.helpQueue(courseId)` and the day's budget is not paused, publishes `{ courseId, id, state }` there, charged to Live's budget like the activity feeds. The topic is readable with the public key, so the notice never names the student, the step or the kind; the queue itself comes from `GET /api/assistance`.

Operator steps: apply the migration, then set `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` (Supabase, Settings, API) on the reader only, never as a `PUBLIC_` variable.

#### Learning insights

Tutors Time's Insights section (Struggle by step, Help response) and the Help and feedback panel on a student's page show an educator of the course read-only numbers over the help requests and lecturer annotations stored in a chosen day, 7 days or 30 days: the lab steps ranked by requests and waiting time, the time to acknowledge and to resolve per day and kind of help, and a student's requests raised, hints read and annotations received. The arithmetic, the read and the reader's answer are `@tutors/insights` (`src/services/insights`); the reader's server composes them in `src/apps/reader/src/lib/server/insights.ts` behind one route:

- `GET /api/insights?courseId=&span=day|week|month&day=YYYY-MM-DD[&learnerId=]` answers `{ period, insights }` or `{ period, progress }` to an educator of the course (its published `enrollment.educators`, in a course whose whitelist admits them), and `{ message, reason }` to anyone else. Tutors Time calls it from `PUBLIC_TIME_ORIGIN` with the reader's session (`credentials: "include"`); the reader answers that origin and its own, and refuses any other with 403.

The reads go through two views, never the tables, each with no free text (no student name, no hint, no annotation body). Both run as the caller (`security_invoker`) and are closed to `anon` and `authenticated`, so only the service-role client reads them:

| View | Rows of | Read by |
|------|---------|---------|
| `insights_help_requests` | `assistance_requests` | `@tutors/insights` (`supabaseInsightsRead`) |
| `insights_annotations` | `feedback_annotations` | `@tutors/insights` (`supabaseInsightsRead`) |

Each read names the course and a half-open period over an index that leads with both (`idx_assistance_requests_course_time`, `idx_feedback_annotations_course_time`), in pages of Supabase's 1000 rows. With fewer than 5 students with records in the period, and for a step or a kind of help on a day asked about by fewer than 5 students, only counts are shown, never a median or 90th percentile. A database without the views answers `not-ready`, and Time shows the insights pages empty with one message. Operator steps: apply `operate/supabase/migrations/20261216001300_insights_views.sql` after the help request and feedback migrations; the reader needs the same `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`, and Tutors Time needs `PUBLIC_READER_ORIGIN` pointing at the reader. The session cookie reaches the reader only when Time and the reader are on the same site (for example `time.tutors.dev` and `tutors.dev`).

### Identity

Only the reader signs people in, with GitHub through Better Auth:

- `@tutors/identity` (`src/platform/identity`) holds the contracts: an `Actor` (a verified subject, login,
  name, email and image), a `SessionPort` that resolves one per request, and an `IdentityClient` with
  `signIn` and `signOut`. It imports nothing.
- `@tutors/identity-sveltekit` (`src/services/identity/sveltekit`) is the adapter. Its `/server` entry,
  `createIdentityHandle`, runs last in the reader's `hooks.server.ts` and sets a verified, request-scoped
  `locals.actor`; its `/client` entry, `createIdentityClient`, is what the reader's root layout hands to
  `@tutors/connect`.
- `@tutors/connect` keeps the signed-in learner in the browser and never sees Better Auth.
- Every server route that touches personal data starts from `locals.actor`.

Configuration, session continuity and the rollout checkpoints are in
[identity-rollout.md](guides/identity-rollout.md). The time app relies on the reader's session (above);
catalogue, live and the validator have no sign-in.

### Other seams that exist today

A few more places already take their outside world as a parameter, each in its own idiom:

| Seam | Contract | Implementations | Chosen by |
| --- | --- | --- | --- |
| Course files | `FileSystemPort` and `DiagramPort` in `src/course/rules/src/ports.ts` | `MemoryFileSystem` in `src/course/rules/src/adapters`; a disk adapter in `src/course/creation` | the CLI, the validator, the reader's create wizard |
| Time rows | `TutorsTimeSource` in `src/services/time/src/services/source.ts` | `readerTimeSource` (the reader's HTTP API) and `supabaseTimeSource`, in the same file | `setTutorsTimeSource` in the reader's and the time app's client code; with none set, the Supabase source |
| Learner profile | `ProfileStore` in `src/services/identity/connect/src/types.ts` | `localStorageProfile`, and a store over the data API | `@tutors/connect` itself |
| Log transport | `addTransport` in `@tutors/logger` | `createSupabaseErrorTransport` in `@tutors/community` | each web app's `hooks.client.ts` |

`src/course/types/src/ports.ts` also declares `PresencePort`, `ProfilePort` and `LearningEventSink`, but
no code implements or uses them yet.

## Where the boundaries are enforced

### The dependency-cruiser rules

`tools/config/.dependency-cruiser.cjs` holds every rule. `pnpm test:runway` runs them through
`tests/architecture/dependency-rules.test.ts`, which first proves each rule can fail on the negative
fixtures in `tests/architecture/fixtures/workspace`, then checks `src/` against the baseline.
`pnpm architecture-report` prints every violation, known ones included.

The **area rules** are the direction rule, one per area:

| Rule | In plain words |
| --- | --- |
| `area-course` | `src/course` imports nothing from `src/platform`, `src/services`, `src/ui` or `src/apps` |
| `area-platform` | `src/platform` imports nothing from `src/services`, `src/ui` or `src/apps` |
| `area-services` | `src/services` imports nothing from `src/ui` or `src/apps` |
| `area-ui` | `src/ui` imports nothing from `src/apps` |

The **layer rules** are older and finer: they order the packages within and across areas, so that, for
instance, `@tutors/course` cannot import `@tutors/community` even though both are in `src/services`. A
package may import from its own layer or any layer below it.

| Rule | The layer, and its packages |
| --- | --- |
| `layer-foundation` | foundation: `src/course/types`, `src/course/model`, `src/course/rules`, `src/course/creation`, `src/course/generator` (and both generators), `src/apps/cli`, `src/services/time`, `src/services/community/realtime`, `src/platform/identity`, `src/platform/logger`, `src/platform/metrics`; it imports from no layer above |
| `layer-core` | core: `src/platform/runes`, `src/services/course`, `src/services/data`, `src/ui/accessibility`, `src/platform/i18n` |
| `layer-feature` | feature: `src/ui/themes`, `src/services/community`, `src/services/identity/connect`, `src/services/identity/sveltekit`, `src/services/community/realtime-supabase`, `src/platform/rbac`, `src/platform/privacy`, `src/ui/tours` |
| `layer-ui-primitives` | ui-primitives: `src/ui/primitives` |
| `layer-ui-navigators` | ui-navigators: `src/ui/navigation` |
| `layer-ui-components` | ui-components: `src/ui/components`. Above it is the top layer, the web apps (every folder in `src/apps` but `cli`), which has no rule of its own |

`src/course/quiz`, `src/platform/app-config` and `src/platform/runtime` are in no layer, so only the area
rule holds them.

The **boundary rules** each protect one seam:

| Rule | In plain words |
| --- | --- |
| `no-app-to-app` | An app never imports another app; shared code goes in a package |
| `no-cross-workspace-relative-import` | Another package is imported by its name (`@tutors/...`), never by a relative path into its source, so the dependency is declared in `package.json` |
| `no-cross-package-cycle` | No import cycle leaves a package and comes back; a cycle inside one package is allowed |
| `tutors-types-self-contained` | `src/course/types` imports nothing outside itself: no package, no npm dependency, no Node built-in |
| `course-rules-no-file-system` | `src/course/rules` imports no Node built-in; it reads a course only through its `FileSystemPort` |
| `identity-contracts-self-contained` | `src/platform/identity` imports nothing outside itself |
| `identity-provider-only-in-adapter` | Only `src/services/identity/sveltekit` imports Better Auth |
| `identity-no-server-in-browser` | A Svelte component, `+page`/`+layout` load or client entry cannot reach a server module, private environment variables or Better Auth's server code, even through a barrel |
| `realtime-contracts-self-contained` | The Realtime port, `src/services/community/realtime`, imports nothing outside itself; adapters depend on it, not the reverse |
| `no-database-client-in-browser-code` | Browser code never imports `@supabase/supabase-js` at runtime. Exceptions: the anon client factory (`src/services/community/src/utils/supabase-client.ts`), server-only files and type-only imports |
| `ui-primitives-no-data-features` | `src/ui/primitives` imports none of `@tutors/community`, `@tutors/connect`, `@tutors/data-api` or `@tutors/rbac`; it takes users, events and permissions as props or context |

### The architecture tests

`tests/architecture/` (runway tier A in [tests/TESTING.md](../tests/TESTING.md)) holds:

| Test | What it holds |
| --- | --- |
| `dependency-rules.test.ts` | Every rule above, against its negative fixtures and then against `src/` and the baseline |
| `realtime-boundary.test.ts` | Only the Supabase Realtime adapter, and the whiteboard editor's static page, open a channel |
| `browser-data-access.test.ts` | What browser code does with the anon client: public reads, error reports and three named functions; anything else belongs behind a route |
| `pdf-worker.test.ts` | The PDF worker the reader ships matches the `pdfjs-dist` that `@tutors/ui-components` imports |
| `knip-report.test.ts` | The knip report (`pnpm check:knip`: unused files, exports and dependencies) flattens to stable baseline lines |
| `architecture-doc.test.ts` | This document: every package, path and rule it names exists, and every package and rule that exists is named |

### Known-violation baselines

Each baseline lists findings that predate its check. The check fails on a new finding and on a line that no
longer occurs, so a baseline can only shrink: fix the finding and delete its line in the same pull request.

| Baseline | What it lists today |
| --- | --- |
| `tests/architecture/known-violations.txt` | Four lines, three imports: `@tutors/course` reading the icon library from `@tutors/themes` (as `layer-core` and as `area-services`), and `@tutors/rbac`'s lock store reaching the anon Supabase client and the data API (`area-platform`, twice) |
| `tests/architecture/known-knip.txt` | Empty: any knip finding fails |
| `tests/architecture/known-portability.txt` | Ties to Netlify, Supabase and tutors.dev in product code (`pnpm check:portability`, [#345](https://github.com/tutors-sdk/tutors-mono-repo/issues/345)) |

## The root folders

| Folder | What lives there |
| --- | --- |
| `src/` | All product code, in the five areas above |
| `tests/` | Every test suite, by kind rather than by area: `unit`, `bdd`, `contract`, `architecture`, `conformance`, `security`, `e2e-stack`, `release` and more. [tests/TESTING.md](../tests/TESTING.md) maps each directory to its tier and runner; browser tests for one app sit in `src/apps/<app>/tests/e2e` |
| `tools/` | What builds and checks the repository: `tools/scripts` (the repository checks in `checks/`, release tooling, the API report generator, the restructure program), `tools/config` (dependency-cruiser, knip, Stryker, Playwright and the extra Vitest configs), `tools/patches` (pnpm patches) and `tools/jsr-forward` ([README](../tools/jsr-forward/README.md)) |
| `operate/` | What runs it: `operate/deploy` (Kubernetes bases and overlays, staging, [README](../operate/deploy/README.md)), `operate/observability` (Prometheus and Grafana compose stack), `operate/supabase` (migrations and held-back contract steps) |
| `reports/` | `reports/api`: the public surface of seven libraries, written by `pnpm api-report` and checked by `pnpm api-report:check` |
| `release/` | The release harness inputs: claims, SLOs, the deployed manifest ([release/README.md](../release/README.md)) |
| `docs/` | This document, the [course page walkthrough](COURSE-PAGE-WALKTHROUGH.md), the [design system](DESIGN.md), [guides](guides/README.md), and privacy, data, security and container notes |

The root keeps the workspace files (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`) and the
configs tools look for there: `tsconfig.base.json`, `vitest.config.ts`, `eslint.config.mjs`, the
`Dockerfile` and `compose.yaml`.

## Where to start

| You want to | Start in | And read |
| --- | --- | --- |
| Change how a course page looks or behaves | `src/ui/components`, then the reader's route | [COURSE-PAGE-WALKTHROUGH.md](COURSE-PAGE-WALKTHROUGH.md), [DESIGN.md](DESIGN.md) |
| Add or fix a translation | `src/platform/i18n/src/messages` | the completeness suite, `tests/completeness` |
| Add or change a course check (`V0nn`) | `src/course/rules` | [VALIDATOR-COURSE-CHECKS.md](VALIDATOR-COURSE-CHECKS.md), [src/course/rules/README.md](../src/course/rules/README.md) |
| Change what the generator writes | `src/course/generator` | `tests/generator/claims.yaml` and `pnpm check:generator-diff` |
| Store or read something personal | a contract in `src/services/data`, a route in `src/apps/reader/src/routes/api` | [SERVER-WRITES.md](guides/SERVER-WRITES.md), `tests/security/mutating-routes.txt` |
| Change the database | `operate/supabase/migrations` | [MIGRATIONS.md](guides/MIGRATIONS.md) |
| Add an environment variable | `src/platform/app-config/src/env-contract.js` and `.env.example` | `pnpm check:env` |
| Add a package | the leftmost area that can hold it | that area's README and the tables above; a new package also needs a place in a layer in `tools/config/.dependency-cruiser.cjs` and, if it is nested, a glob in `pnpm-workspace.yaml` |
| Add a requirement | `tests/bdd/features` | [EARS-METHODOLOGY.md](guides/testing/EARS-METHODOLOGY.md) |
| Run or deploy containers | `compose.yaml`, `operate/deploy` | [LOCAL-CONTAINERS.md](LOCAL-CONTAINERS.md), [operate/deploy/README.md](../operate/deploy/README.md) |

## Where this is going

The direction rule already inverts dependencies, but only Realtime, identity and the course files sit
behind finished ports; most Supabase access is still spread across `@tutors/community`, `@tutors/rbac`,
the time library and the reader's server. A design for ports and adapters on this layout, which keeps the
area rule and adds three dependency-cruiser rules and a series of small pull requests, is proposed in
[#693](https://github.com/tutors-sdk/tutors-mono-repo/pull/693). It is a proposal awaiting approval: none
of the new ports it describes exists yet, and this document will change as they land.
