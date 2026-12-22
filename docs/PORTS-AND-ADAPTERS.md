# Design: ports and adapters on the src layout

**Status:** proposed, for approval. Nothing here is implemented; implementation waits for approval.
**Baseline:** `tutors-mono-repo` `main` at `3569513b`, the `src/` layout of [REPO-RESTRUCTURE.md](REPO-RESTRUCTURE.md).
**Replaces:** PR #482 (hexagonal architecture on the old layout), closed on 16 December.
**See also:** [HEXAGONAL-ARCHITECTURE.md](HEXAGONAL-ARCHITECTURE.md), which plans this design as one of four gaps and, if approved, changes where two of its adapters live and replaces its PRs 8 and 9.

## Goal

A contributor working on a feature can run its tests without Supabase, and can see from one file
what the feature needs from the outside world. The design does this with **no second layer system**:
the area rule the restructure added (`course ← platform ← services ← ui ← apps`) is already a
dependency-inversion rule, and a port is simply an interface placed so that the rule points the right
way.

Every count in this document comes from a command run on the baseline; the commands are in
[the appendix](#appendix-how-the-numbers-were-measured).

## What is there today

The repository already has ports. They grew one at a time, each in its own idiom. Two are finished and held
by a rule; the others stop part of the way:

| Seam                    | Port                                                                    | Adapters                                                                      | Who chooses                                                             | State                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Course files            | `FileSystemPort` in `src/course/rules/src/ports.ts`                     | `adapters/memory-fs.ts` beside it; `diskCourse` in `src/course/creation`       | the CLI, the validator, the reader's wizard                             | **Finished.** Rule `course-rules-no-file-system`                                                          |
| Realtime                | `@tutors/realtime` (`src/services/community/realtime`)                  | `@tutors/realtime-supabase`; `offlineAdapter` in the port                     | `src/services/community/src/services/realtime.ts`, from the environment | Finished, but chosen inside a library, not by the app                                                     |
| Identity                | `SessionPort`, `IdentityClient` in `@tutors/identity` (`src/platform`)  | `@tutors/identity-sveltekit` (Better Auth)                                    | the reader's `hooks.server.ts`                                          | **Finished.** Rule `identity-provider-only-in-adapter`                                                    |
| Time data               | `TutorsTimeSource` in `src/services/time/src/services/source.ts`        | `readerTimeSource` (HTTP), `supabaseTimeSource`, both in the same file         | `hooks.client.ts` of reader and time, through `setTutorsTimeSource`     | Half: the default, when nobody sets a source, is Supabase, and nothing in `src/` calls `initSupabase`     |
| Learner profile         | `ProfileStore` in `src/services/identity/connect/src/types.ts`          | `localStorageProfile`, `supabaseProfile` (which in fact calls the data API)    | `connect.svelte.ts` itself                                              | Half                                                                                                      |
| Log transport           | `addTransport` in `@tutors/logger`                                      | `createSupabaseErrorTransport` in `@tutors/community`                         | each app's `hooks.client.ts`                                            | Finished, but the adapter sits in a feature package                                                       |
| Shared service ports    | `PresencePort`, `ProfilePort`, `LearningEventSink` in `src/course/types/src/ports.ts` | none                                                          | nobody                                                                  | **Unused**: no file outside `ports.ts` names them (step 4 of [SHARED-TYPES.md](guides/SHARED-TYPES.md) never happened) |

What is not behind a port is Supabase itself, outside Realtime:

| Measure (non-test code under `src/`)                                                          | Today                                                                                                     |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Files importing `@supabase/supabase-js`                                                        | **9** (5 of them type-only), in 4 packages that declare it                                                |
| Places that call `createClient`                                                               | **4**: the browser client in community, the time library, and **two** service-role clients in the reader |
| Files that import community's `supabase-client.ts`                                            | **12**, across `@tutors/community`, `@tutors/connect` and `@tutors/rbac`                                  |
| Files that name a table or database function (`.from("…")`, `.rpc("…")`)                      | **12**, naming them **47** times; two are route files                                                     |
| `PUBLIC_ANON_MODE` checks below `src/apps`                                                    | **24**, in 9 files (18 of them in `@tutors/community`)                                                    |
| Area-rule exceptions in `tests/architecture/known-violations.txt`                             | **3**, and two of them are `@tutors/rbac` reaching the database client and the data API                   |

And the cost shows in the tests. Of the **70** test files that use `vi.mock`, **30** stand in for the
database or its client: **13** mock community's `supabase-client.ts`, and **12** mock
`@supabase/supabase-js` itself, each of them twice, by name and by its path inside `node_modules`
(`src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs`), a path that breaks on
the next upgrade that moves the file. **18** test modules (15 of them BDD steps) use `tests/bdd/support/supabase-recorder.ts`, a
hand-written imitation of the Supabase query builder. A contributor who wants to test presence has to
learn how Supabase builds a query before they can write the first assertion.

`supabase-client.ts` is also misnamed. Of its 251 lines, the client and four reads use Supabase; the
rest are date helpers and eight wrappers around `@tutors/data-api`. `@tutors/connect` and the
analytics service import it only for the wrappers, and so appear to depend on the database when they
do not.

## What a port is in this repository

> A **port** is a TypeScript interface, owned by the code that needs something from outside the
> process, that says what it needs in Tutors' words (the students active in a course in the last
> five minutes, the locks on a course) rather than the technology's (a table, a channel, a query).
> An **adapter** implements a port for one technology. A **composition root**, which is always an
> app, chooses the adapter.

Each port has up to three adapters:

| Kind           | What it does                                                                                   | Where it lives                                                    | Ships to users? |
| -------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------- |
| **Production** | Talks to Supabase, Better Auth, the reader's HTTP API, `node:fs`                               | a technology package to the right of the port, or the app itself | yes             |
| **Offline**    | Does nothing and answers empty: what anonymous mode and an unconfigured environment get         | beside the port (as `offlineAdapter` is beside the Realtime port) | yes             |
| **In memory**  | Keeps what it is given in a `Map`, so a test can seed it, act, and read it back                | `tests/support/ports/`                                            | no              |

A port's file holds interfaces and plain data types, and imports types only. It names no table, no
channel, no `Response`, no Svelte store. It is also where the port is documented: a contributor
reading `ports.ts` learns everything the package needs from outside, and nothing else.

**The offline adapter is the default.** Code that nobody configured talks to nothing. That is the
opposite of today's time library, whose default is a Supabase client that throws because it was never
initialised, and it is what makes "test without Supabase" the path of least resistance: a test that
configures nothing gets a package that works and stores nothing, and a test that wants data hands in
an in-memory adapter.

Not everything outside the process needs a new port. Where the standard already gives one, the design
uses it: **`fetch` is a port** (the course loader and `readerTimeSource` already take it as an
argument), the **clock** is `now()` in `@tutors/runtime`
with its `HARNESS_NOW` seam, and **logging** already has transports. A port earns its place only
where a technology would otherwise leak into code that is not about it.

## Where ports live

The direction rule says a package may import from its own area or one to its left. A port therefore
goes in **the leftmost area whose code needs it**, and its production adapter goes **in the same area
or to the right**. The adapter imports the port (leftwards, allowed); the code that needs the port
imports nothing of the adapter; only an app imports both. That is dependency inversion, and the area
rule already enforces it.

```mermaid
flowchart RL
  subgraph apps["src/apps (composition roots)"]
    compose["reader/src/lib/compose.ts<br/>+ hooks.client.ts / hooks.server.ts"]
    serverdb["reader/src/lib/server/supabase/<br/>(service-role adapter)"]
    readerports["reader/src/lib/server/ports.ts<br/>ReaderStore"]
  end
  subgraph services["src/services"]
    supa["supabase/ (@tutors/supabase)<br/>browser client + adapters"]
    community["community/src/ports.ts<br/>+ adapters/offline.ts"]
    rt["community/realtime (port)"]
  end
  subgraph platform["src/platform"]
    rbac["rbac/src/ports.ts<br/>LockStore + offline"]
    identity["identity (SessionPort)"]
  end
  supa -- implements --> community
  supa -- implements --> rbac
  compose -- chooses --> supa
  compose -- configures --> community
  compose -- configures --> rbac
  serverdb -- implements --> readerports
  rt -. "adapter: realtime-supabase" .-> supa
```

Four placements were compared.

**A. A `ports.ts` beside the code that needs it (recommended).** `src/<area>/<package>/src/ports.ts`,
exported as `@tutors/<package>/ports`, with the offline adapter in `src/adapters/offline.ts` next to
it. This is what `@tutors/course-rules` already does (`src/ports.ts`, `src/adapters/memory-fs.ts`),
and what rung 8 of the ladder did for content locks (`LockStore` in `@tutors/rbac`, the store in the
reader, `setLockStore` in `hooks.client.ts`). It adds no package and no ring, a contributor finds the
port where they find the feature, and the area rule needs no change.

**B. One package per port.** `@tutors/realtime` is this shape, and it is right for it: the port
carries a gateway with real behaviour, shared by two consumers. As the general rule it would add a
workspace (a `package.json`, an API report, an entry in the layer list, a knip entry) for every port:
around eight more on top of the 38 there are. Kept as the exception for a port that more than one
package implements or consumes, as Realtime and identity are.

**C. One central ports package, `src/platform/ports`.** This is #482's `@tutors/application/ports`
moved to the new layout, and it does not fit it. `FileSystemPort` is needed in `src/course`, which
may not import `src/platform`, so it could never move there; and a central package must import the
vocabulary of every feature it serves (presence rows from community, locks from rbac), dragging
service types into the platform area. It is a second ring system laid over the areas, which is what
made #482 large.

**D. Every port in `@tutors/tutors-types`.** The shared-types plan proposed it, and
`src/course/types/src/ports.ts` exists. Anything can import the types package, so the rule would
hold, but the course area would become the home of presence and locking, and nothing yet
implements or consumes those three ports. Ports belong to the code that needs them.

**Technology adapters: one package per technology.** The browser's Supabase adapters go in a new
`src/services/supabase` (`@tutors/supabase`), with the one browser client in it. Grouping by
technology rather than by port means one package declares `@supabase/supabase-js` for the browser,
one module creates the browser client, and a contributor who changes the database looks in one
folder. The reader's server keeps its own service-role adapter in `src/apps/reader/src/lib/server/supabase/`,
because it is server-only, holds the service key, and only the reader uses it (see the open
questions). `@tutors/realtime-supabase` stays where it is for now.

## Which ports

Every outside dependency the code reaches, what couples to it today, and what the design does with
it. "Files" counts non-test files under `src/`.

| Outside dependency                                          | Coupling today                                                                                                                                                                                                                             | Port                                                                                                                              | Production adapter                                                       | Offline                                    | In memory (tests)                    | Composition root                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Supabase, content locks (browser read; write via the data API) | `src/platform/rbac/src/lock-store.ts`: 1 table, plus `$app/env` and `@tutors/data-api`; 2 of the 3 area exceptions                                                                                                                        | **`LockStore`** in `src/platform/rbac/src/ports.ts` (`locks(courseId)`, `setLock(…) → saved / refused / unavailable / unreachable`) | `supabaseLockStore(client, dataApi)` in `@tutors/supabase`                | `offlineLockStore` (no locks, "unavailable") | `tests/support/ports/locks.ts`      | reader `src/lib/compose.ts`, called from `hooks.client.ts`                                        |
| Supabase, stored activity (`tutors-connect-latest`, `realtime_watch`) | `supabase-client.ts` (3 reads, 1 rpc), used by `presence.svelte.ts`, `live.svelte.ts`, `live-feed.ts`; 11 `PUBLIC_ANON_MODE` checks guard the reads and their callers                                                                                  | **`ActivityReader`** in `src/services/community/src/ports.ts` (`recentInCourse`, `recentEverywhere`, `watch(topic) → budget tier`) | `supabaseActivity(client)` in `@tutors/supabase`                          | empty lists, tier `null`                    | `tests/support/ports/activity.ts`   | reader and live `compose.ts`                                                                      |
| Supabase, catalogue (`tutors-connect-courses`, `get_student_count`) | `src/services/community/src/services/catalogue.ts`: 2 tables, 1 rpc                                                                                                                                                               | **`CatalogueReader`** in the same `ports.ts`                                                                                      | `supabaseCatalogue(client)`                                              | empty                                      | `tests/support/ports/catalogue.ts`  | catalogue `compose.ts`                                                                            |
| Supabase Realtime                                           | Already a port. Chosen inside `src/services/community/src/services/realtime.ts` from the environment                                                                                                                                       | `RealtimeAdapter` (unchanged)                                                                                                     | `supabaseRealtimeAdapter` (unchanged)                                    | `offlineAdapter` (unchanged)               | `tests/support/ports/realtime.ts` (rung 8's `memory-realtime.ts`) | reader and live `compose.ts`: the choice moves from the library to the app                       |
| Supabase, `app_errors` (browser log lines)                  | `src/services/community/src/utils/error-transport.ts`, wired by 4 apps' `hooks.client.ts`                                                                                                                                                   | the logger's transport (unchanged)                                                                                               | `supabaseErrorTransport(client, app)` in `@tutors/supabase`              | no transport                               | a transport that collects            | each app's `compose.ts`                                                                           |
| Supabase, health (`/healthz`)                               | `src/services/community/src/utils/health-check.ts`, imported by 4 apps' `healthz` routes                                                                                                                                                    | **`HealthProbe`** (`reachable()`, `recentErrors()`), declared in `@tutors/supabase` and used only by apps                          | `supabaseHealth(client)`                                                 | "not configured"                           | a fixed answer                       | each app's `healthz/+server.ts` via `compose.ts`                                                  |
| Supabase, time data                                         | `src/services/time/src/services/supabase.ts` and `supabaseTimeSource`: a client nobody in `src/` initialises                                                                                                                                | `TutorsTimeSource` (unchanged)                                                                                                    | `readerTimeSource` (unchanged); `supabaseTimeSource` **deleted**           | a source that says it is not configured    | `tests/support/ports/time.ts`       | reader and time `hooks.client.ts` (already)                                                       |
| Supabase service role (the reader's server writes and reads) | 5 files in `src/apps/reader/src/lib/server` import the client; **two** client factories (`service-client.ts`, `supabase-service.ts`); 12 route files reach the database; 2 route and 3 library files name tables                       | **`ReaderStore`** in `src/apps/reader/src/lib/server/ports.ts`: learner records, status, profile, latest activity, course visits, locks, whiteboards, time rows, enrolment, Moodle submissions | `src/apps/reader/src/lib/server/supabase/`, one service-role client     | `null` store: routes answer 503, as today  | `tests/support/ports/reader-store.ts` | reader `hooks.server.ts` puts it on `event.locals.store`                                          |
| Supabase, Live publish claims (`realtime_claim_live_publish`) | `src/services/community/src/services/live-activity.server.ts` takes a `SupabaseClient`                                                                                                                                                   | **`LiveClaims`** (`claim(courseId) → topics, tier`) in community's `ports.ts`                                                    | in the reader's `lib/server/supabase/`                                   | nothing claimed                            | `tests/support/ports/live-claims.ts` | reader `routes/api/live/activity/+server.ts` via `locals`                                         |
| The reader's data API (browser → `/api/*`)                   | `dataApi`, a concrete object imported by 7 files                                                                                                                                                                                           | **`DataApi`**, the type of the object that exists (its contract is already `contract.ts`)                                          | `dataApi` (fetch, unchanged)                                             | the anonymous-mode `null` it returns today | `tests/support/ports/data-api.ts`   | passed to the adapters that write (locks, profile) in `compose.ts`                                |
| Better Auth                                                 | Already a port, already enforced                                                                                                                                                                                                           | `SessionPort`, `IdentityClient` (unchanged)                                                                                       | `@tutors/identity-sveltekit` (unchanged)                                 | the anonymous session                      | a fixed actor                        | reader `hooks.server.ts` (already)                                                                |
| Course files on disk                                        | Rules: already a port. The generator library: 6 files import Node's `fs` or `path`, and `file-utils.ts` alone makes 34 `fs` calls                                                                                                                                           | `FileSystemPort` (unchanged)                                                                                                      | `diskCourse` (unchanged)                                                 | n/a                                        | `MemoryFileSystem` (unchanged)       | **later**: moving the generator onto it is its own piece of work                                  |
| Course host (`tutors.json`)                                 | `getOrLoadCourse(courseId, fetch)` already takes `fetch`                                                                                                                                                                                   | `fetch`                                                                                                                           | SvelteKit's `fetch`                                                      | n/a                                        | a fake `fetch`                       | unchanged                                                                                         |
| Moodle web services, Netlify site lookup                    | `moodle-client.ts` and `educator.ts` call the global `fetch` and read `$app/env/private`                                                                                                                                                    | `fetch`, passed in                                                                                                                | unchanged                                                                | n/a                                        | a fake `fetch`                       | **later**                                                                                         |
| Prometheus, the clock, logging                               | in-process libraries with their own seams (`@tutors/metrics`, `now()`, transports)                                                                                                                                                         | none needed                                                                                                                       |                                                                          |                                            |                                      |                                                                                                   |

How a library receives its adapters follows the idiom the code already has: a setter called once by
the app (`setTutorsTimeSource`, `addTransport`, rung 8's `setLockStore`). Each package with ports gets
one, `configureCommunity({ activity, catalogue, realtime })` and `setLockStore(store)`, and starts
with its offline adapters. On the server, where one module is shared by every request, nothing is
set globally: the reader's `hooks.server.ts` puts the store on `event.locals`, which is per request.

Each app gets one `src/lib/compose.ts` (kept from #482) that reads the environment once and returns
the adapters; `hooks.client.ts` and `hooks.server.ts` call it. **Anonymous mode becomes a choice made
there**: `PUBLIC_ANON_MODE=TRUE` composes offline adapters, and the 19 checks of it in
`@tutors/community` and `@tutors/rbac` go (15 because the port makes them unnecessary, 4 because they
repeat the data API client's own check). The checks in UI components (3, which decide what to show),
in `@tutors/connect` (1) and in the data API client (1) stay.

```ts
// src/apps/reader/src/lib/compose.ts (sketch)
export function composeReader(env: PublicEnv) {
  if (anonymous(env) || !supabaseConfigured(env)) return offline();
  const client = browserClient(env);
  return {
    locks: supabaseLockStore(client, dataApi),
    community: { activity: supabaseActivity(client), realtime: supabaseRealtimeAdapter(client) },
    errors: supabaseErrorTransport(client, "tutors-reader")
  };
}
```

A test then reads like the feature, not like the database:

```ts
const activity = memoryActivity([{ course_id: "web-dev", student_id: "ada", received_at: minutesAgo(2) }]);
configureCommunity({ activity });
await presenceService.refresh("web-dev");
expect(presenceService.online()).toEqual(["ada"]);
```

Each port also gets a **contract suite** (kept from #482): `tests/contract/ports/<port>.contract.ts`,
plain cases run against the in-memory adapter and against the Supabase adapter over the existing
`supabase-recorder`, so the two cannot drift. The recorder stays, but only the adapter's contract
tests use it.

## How the rule is enforced

Three dependency-cruiser rules, added to `tools/config/.dependency-cruiser.cjs`, and one source test.

```js
{
  name: "database-client-only-in-adapters",
  comment:
    "Only an adapter talks to Supabase. Code that needs data depends on a port in its own package's " +
    "ports.ts; the browser's adapters are in src/services/supabase and the reader server's in " +
    "src/apps/reader/src/lib/server/supabase. To test without a database, configure the package with an " +
    "in-memory adapter from tests/support/ports. See docs/PORTS-AND-ADAPTERS.md.",
  severity: "error",
  from: {
    path: "^src/",
    pathNot: "^src/services/(supabase|community/realtime-supabase)/|^src/apps/reader/src/lib/server/supabase/"
  },
  to: { path: "(^|/)@supabase/" }
},
{
  name: "adapters-only-in-composition-roots",
  comment:
    "A library depends on a port, never on an adapter: the app chooses the adapter, in " +
    "src/apps/<app>/src/lib/compose.ts or its hooks. See docs/PORTS-AND-ADAPTERS.md.",
  severity: "error",
  from: { path: "^src/(course|platform|services|ui)/", pathNot: "^src/services/(supabase|community/realtime-supabase|identity/sveltekit)/" },
  to: { path: "^src/services/(supabase|community/realtime-supabase|identity/sveltekit)/" }
},
{
  name: "ports-import-only-types",
  comment:
    "A port says what a package needs in Tutors' words. It imports types only: no framework, " +
    "client or adapter, so reading it tells a contributor everything the package needs from outside.",
  severity: "error",
  from: { path: "/src/ports\\.ts$" },
  to: { dependencyTypesNot: ["type-only"] }
}
```

The first replaces today's `no-database-client-in-browser-code`, which lets server files and type-only
imports through; the new one holds for both. It counts type-only imports on purpose: a
`SupabaseClient` in a signature is how the reader's routes came to depend on the database.

The source test generalises `tests/architecture/realtime-boundary.test.ts`: `git grep` for a table or
database function named as a string (`\.(from|rpc)\(\s*["'][a-zA-Z_-]+["']`) finds matches only in the
two adapter folders. dependency-cruiser cannot see a string, and #482's Rule 0355 showed the test is
cheap.

The rules land **first**, with today's violations in `tests/architecture/known-violations.txt`, which
may only shrink. Each migration PR deletes its lines, so progress is visible in one file and no PR can
add a new coupling while the work is under way.

**How a violation reads.** A contributor who imports the client into a service sees this from
`pnpm architecture-report` (and `pnpm test:runway` fails with the same line):

```text
  error database-client-only-in-adapters: src/services/community/src/utils/supabase-client.ts → @supabase/supabase-js
    Only an adapter talks to Supabase. Code that needs data depends on a port
    in its own package's ports.ts; the browser's adapters are in
    src/services/supabase and the reader server's in
    src/apps/reader/src/lib/server/supabase. To test without a database,
    configure the package with an in-memory adapter from tests/support/ports.
    See docs/PORTS-AND-ADAPTERS.md.

  error adapters-only-in-composition-roots: src/services/community/src/services/realtime.ts → @tutors/realtime-supabase
    A library depends on a port, never on an adapter: the app chooses the
    adapter, in src/apps/<app>/src/lib/compose.ts or its hooks. See
    docs/PORTS-AND-ADAPTERS.md.
```

Both are real: they are two of the **11** lines the rules report on `main` today (run in the
appendix). `database-client-only-in-adapters` reports 8 files: the time library's client, community's
client and its server file, and five in the reader's server, which move into
`lib/server/supabase/` in PRs 8 and 9. `adapters-only-in-composition-roots` reports 3: the three
places community picks the Realtime adapter itself instead of being given it. `ports-import-only-types`
reports none: the ports that exist already keep to it.

The message names the rule, the import, where the code should go instead and how to test without
the database. Every rule gets a negative fixture in `tests/architecture/fixtures`, as the existing
rules have.

## The migration, in small pull requests

Each PR ships on its own, changes no behaviour a user sees unless it says so, and stays under about
40 files. The order is by value: the first ones remove area exceptions and the Supabase mocks that
make community tests hardest to write.

| #   | PR                                                    | What it does                                                                                                                                                                                                                                                                                                                                                          | Removes                                                                                                                                                                                       | Tested by                                                                                                                                                                       | Files (est.) |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 1   | **The rules and the guide**                           | The three rules and the source test, with today's violations as baseline lines; a fixture per rule; `docs/guides/PORTS.md` (the convention, and "testing without Supabase" in one page); links from CONTRIBUTING and the src READMEs                                                                                                                                  | nothing yet: it stops the coupling growing                                                                                                                                                    | the fixtures in `tests/architecture/dependency-rules.test.ts`                                                                                                                   | ~10          |
| 2   | **Split `supabase-client.ts`**                        | Date helpers to `utils/dates.ts`, the data-API wrappers to `services/learner-record.ts`; `supabase-client.ts` keeps the client and four reads                                                                                                                                                                                                                          | `@tutors/connect` and the analytics service stop importing the database module; 4 `PUBLIC_ANON_MODE` checks that repeat the data API's; test files that mocked the module to reach a wrapper mock the wrapper's module instead | existing unit tests, unchanged in what they assert                                                                                                                             | ~20          |
| 3   | **`LockStore`** (rung 8's shape)                      | `src/platform/rbac/src/ports.ts`, `setLockStore`, `offlineLockStore`; the Supabase read and data-API write move to the reader as its adapter (moved into `@tutors/supabase` in PR 4)                                                                                                                                                                                 | **2 of the 3 area exceptions**; `@tutors/rbac` drops `@tutors/community` and `@tutors/data-api`; 1 `PUBLIC_ANON_MODE` check                                                                    | `tests/unit/rbac/lock-store.test.ts` on the in-memory store; the content-lock BDD Rules; contract suite for `LockStore`                                                           | ~14          |
| 4   | **`@tutors/supabase`**                                | The package, the one browser client, the error transport and the health probe moved in; the lock adapter from PR 3; apps import them in a new `compose.ts`. Community's `supabase-client.ts` takes its client from the package for now (one baseline line, gone in PR 5)                                                                                             | `@tutors/community` no longer creates a client, exports a transport or a health check; 4 apps stop importing `@tutors/community/utils/*`                                                       | `health-check` and error-hook tests on the moved code; a conformance test that each app's `compose.ts` picks Supabase when it is configured and offline when it is not          | ~34          |
| 5   | **Community: `CatalogueReader`**                      | The port, `configureCommunity`, the offline and Supabase adapters; the catalogue app composes it                                                                                                                                                                                                                                                                      | 2 tables and 1 rpc out of community; `catalogue-without-supabase.test.ts` becomes the offline adapter's test                                                                                   | catalogue unit tests on the in-memory reader; contract suite                                                                                                                     | ~15          |
| 6   | **Community: `ActivityReader` and Realtime's choice** | Presence and Live read through the port; `realtime.ts` takes its adapter from `configureCommunity` instead of the environment; `supabase-client.ts` deleted; `@tutors/community` drops `@supabase/supabase-js` and `@tutors/realtime-supabase`                                                                                                                       | 12 `PUBLIC_ANON_MODE` checks in community; community's last browser Supabase import; the baseline line from PR 4                                                                              | presence, live and course-listener unit tests and the presence BDD steps on the in-memory adapters (rung 8's `memory-realtime.ts` arrives here); contract suite                  | ~30          |
| 7   | **Time: offline by default**                          | The default source says it is not configured; `supabase.ts`, `initSupabase`, `getSupabase` and `supabaseTimeSource` deleted (no caller in `src/`; the package is private)                                                                                                                                                                                             | one `createClient`; `@tutors/tutors-time-lib` drops `@supabase/supabase-js`                                                                                                                    | time unit tests and the time BDD steps on `tests/support/ports/time.ts`                                                                                                          | ~12          |
| 8   | **Reader server: `ReaderStore`, learner routes**      | `lib/server/ports.ts`; `lib/server/supabase/` with **one** service-role client (`service-client.ts` and `supabase-service.ts` merge); `store.ts` and `time-data.ts` move in; `hooks.server.ts` sets `locals.store`; analytics, me, profile, presence, visit, whiteboard, locks and time routes use `requireStore(locals)`                                           | a duplicate client; `SupabaseClient` out of `http.ts` and the routes                                                                                                                          | the route tests and `server-data-access` steps on the in-memory store; the e2e stack unchanged                                                                                  | ~28          |
| 9   | **Reader server: educator routes, Moodle, Live claims** | enrolment, course locks and Moodle sync through the store; `submissions-repository.ts` into the adapter; `LiveClaims` for `live-activity.server.ts`                                                                                                                                                                                                                 | the last tables named in route files; `supabase-service.ts`; the `SupabaseClient` and 2 `PUBLIC_ANON_MODE` checks in community's server file                                                  | enrolment, Moodle and live-budget BDD steps on the in-memory store                                                                                                               | ~24          |
| 10  | **Close**                                             | `no-database-client-in-browser-code` removed (the new rule covers it); the baseline for the new rules is empty; ARCHITECTURE, the src READMEs and CONTRIBUTING describe ports as built; `src/course/types/src/ports.ts` adopted or removed (open question 5)                                                                                                         | the last baseline lines                                                                                                                                                                       | the architecture suite                                                                                                                                                           | ~10          |

PR 1 goes first. After it, 2, 3, 7 and 8 are independent of each other; 4 follows 3, 5 follows 4,
6 follows 2 and 5, and 9 follows 8. After PR 10:

| Measure                                                          | Today | After                                                                        |
| ---------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------- |
| Files importing `@supabase/supabase-js`                          | 9     | the two adapter folders (and `realtime-supabase`) only                       |
| `createClient` sites                                             | 4     | 2: the browser client, the service-role client                               |
| Packages declaring `@supabase/supabase-js`                       | 4     | 3: `@tutors/supabase`, `@tutors/realtime-supabase`, the reader               |
| Files naming tables or database functions outside an adapter     | 12    | 0                                                                            |
| `PUBLIC_ANON_MODE` checks below `src/apps`                       | 24    | 5 (UI, `@tutors/connect` and the data API client)                            |
| Area-rule exceptions                                             | 3     | 1 (`@tutors/course` → themes, which is not a port problem)                   |
| Test files mocking the database client or `supabase-js`          | 25    | 0 outside the adapters' contract tests                                       |

**Left for later**, each its own proposal: the generator onto `FileSystemPort`; Moodle and the
Netlify lookup taking `fetch`; folding `@tutors/realtime-supabase` into `@tutors/supabase`; generated
row types for the adapters (step 5 of SHARED-TYPES.md); a `CourseSource` port, if a second course
host ever appears.

## What is kept from #482, and what is dropped

#482 changed 837 files (254 renamed, 189 added, 335 modified, 59 deleted; +14,675 / −8,332), was open
for two months, needed a 21-conflict resolution to coexist with the npm move, raised the mutation
workflow's time limits from 60 to 100 and 150 minutes, and set 44 new mutation floors. It also carried
six themes at once (the rings, branded ids, a pure domain with an access policy, the logger core, the
learning-object vocabulary and a readiness report), so none could be approved without the others.

**Kept**, because they were right and fit the new layout:

- **Composition roots in the apps** (`src/lib/compose.ts`), and anonymous mode as a composition choice
  rather than a check in every library. #482's `composeReader` is the model for PR 4.
- **An in-memory adapter per port, and contract suites** run against it and against recorded Supabase.
- **Tables named only in database adapters** (its Rule 0355), as the source test above.
- **One service-role client** in the reader's server, and **routes that name no table**.
- **The lock store split** into a public read and a data-API write behind one port.

**Dropped**:

- **The rings.** `domain`, `application` and `adapters/{driven,driving}` were a second layer system.
  The areas already say what may import what; ports fit them without new folders. 230 of #482's 254
  renames were this move, into `packages/{domain,application,adapters}`.
- **A package per adapter.** #482 had eleven driven-adapter packages (`clock`, `bus-inprocess`,
  `course-http`, `profile-localstorage` and others). Here there is one per technology, and pure
  adapters live beside their port.
- **Ports with no outside world behind them.** `Clock` (`now()` has a seam), `EventPublisher` and the
  in-process bus, `ContentRenderer` (markdown and Shiki are libraries, not I/O), `CourseFacts` and the
  use-case layer. They added indirection a contributor must read through without isolating anything
  slow, flaky or remote.
- **Memory adapters shipped in a package** (`@tutors/application/testing`) and the rule needed to keep
  product code from importing them. Here they live in `tests/support/ports`, which no product code
  can reach.
- **Everything that is not a port**: branded ids, the domain purity rules, the access policy rewrite,
  `@tutors/logger-core`, the vocabulary and readiness work. Several are worth doing; each is its own
  small PR, proposed on its own merits.

## How this serves the restructure

The restructure's goal is that a newcomer can guess where something lives and be right. Ports add one
guess that is always right: **what a package needs from outside is in its `ports.ts`**. And they
remove the most expensive thing a feature contributor has to learn before writing a test. Today a
change to presence means reading 251 lines of `supabase-client.ts`, learning the query builder to
mock it, and knowing which of community's 18 anonymous-mode checks apply. After PR 6 it means
reading a port of a few methods and seeding an in-memory adapter. A contributor never needs a Supabase project, a key or
the recorder unless they are changing an adapter, and the people who do that are few and know where
to look: two folders.

## Risks and cost

- **A forgotten composition is silent.** An app that never configures community gets offline adapters,
  so presence quietly does nothing in production. Mitigation: `compose.ts` logs which adapters it chose
  at start (as `announceClock` does for the clock), and a conformance test builds each app's adapters
  from a configured environment and asserts the Supabase ones were chosen.
- **Module state on the server.** Setters are global to a module, and SvelteKit's server shares
  modules between requests. Only browser-side services use setters; the server uses `event.locals`.
  Community services that also run during SSR get the same (stateless) adapters from `hooks.server.ts`.
- **Open pull requests.** 12 of the 28 open PRs touch community, rbac, time, the data API or the
  reader's server. The PRs are small and ordered so that each moves few files; none is a mass move,
  so the restructure's crossing script is not needed.
- **Paths in baselines.** Mutation floors, coverage floors and EARS Rules name files. PRs that move a
  file (2, 4, 7, 8, 9) update those keys, as the restructure did.
- **Bundle size.** `@tutors/supabase` must not reach the validator, which uses no database. It reaches
  only the apps that compose it, and the bundle floors will show it if it does not.
- **Cost.** Ten PRs, the largest around 34 files and roughly 200 in all by the estimates above, many
  of them tests that get shorter. One package added (`@tutors/supabase`), none renamed, no database
  migration. The PRs can land one at a time alongside other work; nothing needs a freeze.

## Open questions for Leigh

1. **Where the server adapter lives.** In the reader (`src/apps/reader/src/lib/server/supabase/`), as
   proposed, because only the reader's server writes; or in `@tutors/supabase/server`, beside the
   browser adapters, as #482 did?
2. **Realtime's adapter.** Leave `@tutors/realtime-supabase` as its own package, or fold it into
   `@tutors/supabase` (a package removed, and the restructure ruled out renames only for its own PR)?
3. **Memory adapters.** In `tests/support/ports` (proposed: never shipped, no rule needed), or exported
   as `@tutors/<package>/testing` so the `pnpm dev:signed-in` stub could use them too?
4. **The time library's Supabase source.** Delete it (proposed: nothing in `src/` initialises it, and
   the package is private), or keep it for consumers outside this repository?
5. **`src/course/types/src/ports.ts`.** Its three ports have no importer. Remove them when community's
   ports land, or reshape community's ports to be them?
6. **Rule ids.** The new rules want EARS Rules. #482 reserved 0359 to 0369 and used none of them; use
   that block?
7. **Scope.** Should the generator's move onto `FileSystemPort` join this programme as PR 11, or wait?

## Appendix: how the numbers were measured

All on `3569513b`, from the repository root, excluding `node_modules`, build output and tests unless
stated.

The dependency-cruiser figures come from the three proposed rules run on their own, over the
repository's own options, with dependency-cruiser 18.6.0 (the workspace's version). The run was
made on a checkout without an installed `node_modules`, so `@tutors/*` imports did not resolve to
their source; for the count, `adapters-only-in-composition-roots` also matched the package names
(`^@tutors/(supabase|realtime-supabase|identity-sveltekit)`), which is what an installed workspace
resolves to the folders the rule names. A first run
without the adapters' own folders in `pathNot` reported the identity adapter importing its own files,
which is why the rule above excludes them.

```bash
# the proposed rules: 11 violations, 0 for ports-import-only-types
depcruise src --config proposed.cjs --output-type err   # proposed.cjs: the three rules + require(tools/config/.dependency-cruiser.cjs).options

# files importing @supabase/supabase-js (9), and the type-only ones (5)
grep -rlE "from ['\"]@supabase/" src --include=*.ts --include=*.svelte | grep -v node_modules
grep -rnE "import type .*from ['\"]@supabase/" src --include=*.ts --include=*.svelte | grep -v node_modules | wc -l

# packages declaring it (4)
grep -l "@supabase/supabase-js" $(git ls-files 'src/**/package.json')

# importers of community's supabase-client.ts (12)
grep -rnE "supabase-client" src --include=*.ts --include=*.svelte | grep -v node_modules | grep -E "from ['\"]" | cut -d: -f1 | sort -u

# tables and database functions named in source (12 files, 47 names)
git grep -c -E "\.(from|rpc)\(\s*[\"'][a-zA-Z_-]+[\"']" -- src ':!**/static/**'

# PUBLIC_ANON_MODE checks per file (41 in 20 files; 24 in 9 files below src/apps)
grep -rcE "PUBLIC_ANON_MODE" src --include=*.ts --include=*.svelte | grep -v node_modules | grep -v ":0$"

# test files using vi.mock (70), of them standing in for the database (30), by kind (13 + 12)
grep -rlE "vi\.(mock|doMock)\(" tests | wc -l
grep -rlE "vi\.(do)?[mM]ock\(['\"][^'\"]*(supabase|service-client)" tests | wc -l
grep -rlE "vi\.(do)?[mM]ock\(['\"][^'\"]*supabase-client" tests | wc -l
grep -rlE "vi\.(do)?[mM]ock\(['\"][^'\"]*@supabase/supabase-js" tests | wc -l

# test modules on the Supabase recorder (18)
grep -rl "supabase-recorder" tests --include=*.ts | wc -l

# route files reaching the database (12)
grep -rlE "requireDb|serviceClient|serviceSupabase|lib/server/api/store|readTimeRows" src/apps/reader/src/routes | wc -l

# importers of the data API (7) and of the shared ports in tutors-types (0)
grep -rl "@tutors/data-api" src --include=*.ts --include=*.svelte | grep -v node_modules | wc -l
grep -rn "LearningEventSink\|PresencePort\|ProfilePort" src | grep -v node_modules | grep -v course/types/src/ports.ts

# callers of the time library's Supabase client outside its own package (0)
grep -rn "initSupabase\|supabaseTimeSource" src --include=*.ts --include=*.svelte | grep -v node_modules | grep -v src/services/time/

# #482: 837 files, by status (A 189, D 59, M 335, R 254), and renames into the rings (230)
git fetch origin feat/hexagonal-architecture   # head b56c3108
git diff --name-status -M $(git merge-base FETCH_HEAD origin/main) FETCH_HEAD | cut -c1 | sort | uniq -c
git diff --name-status -M $(git merge-base FETCH_HEAD origin/main) FETCH_HEAD | awk '$1 ~ /^R/ {print $3}' | grep -cE "^packages/(domain|application|adapters)/"

# open PRs touching community, rbac, time, the data API or the reader's server (12 of 28)
gh pr list --state open --limit 60 --json number,files --jq '[.[] | select([.files[].path] | any(test("community|/rbac/|time/src/services|data-api|apps/reader/src/(lib/server|routes/api)/")))] | length'
```
