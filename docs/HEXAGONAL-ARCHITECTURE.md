# Evaluation and design: a full hexagonal architecture on the src layout

**Status:** proposed, for approval. Nothing here is implemented; implementation waits for approval.
**Baseline:** `tutors-mono-repo` `main` at `5042b993`.
**Builds on:** [PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md), which puts Supabase behind ports. That design is
one of the four gaps below; this document evaluates the other three and plans all four as one programme.

## Verdict

Tutors can be made fully hexagonal without rings, without a mass move and without a freeze. The area rule
(`course ← platform ← services ← ui ← apps`) already points every dependency inwards, and three seams
(course files, identity, Realtime) are already finished ports held by a rule. What is missing is in four
places, and they differ a great deal in what they are worth:

| Gap                                                                      | Worth                                                                                   | Cost                      |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------- |
| 1. The database is reached directly                                      | High: 31 test files stand in for Supabase                                               | 7 PRs, about 150 files    |
| 2. The reader's server has no application layer: rules live in routes    | High: who may read or save what is decided in files that also parse HTTP                 | 3 PRs, about 85 files     |
| 3. The browser's core is written in Svelte and reads SvelteKit's `$app`  | Medium: 33 test files mock `$app`, 18 swap in a stand-in for Svelte state                | 4 PRs, about 135 files    |
| 4. The course generator calls `node:fs` directly                         | Low today: the generator is stable and held by a golden-file check                       | 2 PRs, about 40 files     |

With one PR for the rules and one to close, that is **18 pull requests and about 435 files touched**, none of
them a rename of more than a handful of files. PR #482 tried the same destination by moving everything into
rings and changed 837 files in one go.

**Recommendation:** approve gaps 1 and 2 now. They are where a technology leaks into decisions, and they pay
for themselves in tests. Gap 3 is cheap for what it removes and is worth doing after them. Gap 4 makes the
architecture complete rather than better; do it last, or when the generator next needs real work. Stopping
after gap 2 is a sound place to stop, and [Stopping points](#stopping-points) says exactly what would still be
untrue at each one.

Every count in this document comes from a command run on the baseline; they are in
[the appendix](#appendix-how-the-numbers-were-measured).

## What "hexagonal" has to mean to be checked

"Hexagonal" is often used loosely. Here it means six properties, each of which a rule or a test can hold:

| #   | Property                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | **The core names no technology.** Code that decides things imports no framework, database client, HTTP layer, file system or environment.                       |
| H2  | **The core owns its driven ports.** Everything it needs from outside the process is an interface in its own words, in its own package.                           |
| H3  | **Drivers hold no rules.** A route, a component and a CLI command translate a request, call the core and translate the answer. They decide nothing.              |
| H4  | **Only a composition root chooses an adapter.** No library picks one, reads the environment to pick one, or falls back to a real one.                            |
| H5  | **The core runs on in-memory adapters alone.** A test of a rule replaces no module: it hands the core an adapter and reads the result.                           |
| H6  | **H1 to H4 are enforced.** A rule fails the build with a message that says where the code should go instead.                                                     |

The **core** is `src/course`, `src/platform` and `src/services`, less the packages that exist to wrap one
technology. **Drivers** are `src/ui`, the routes in `src/apps` and the CLI. **Composition roots** are the apps.

## Where the code stands

| #   | Today                    | Evidence on the baseline (non-test files under `src/`)                                                                                                                                                                                                                                                              |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | **Partly**               | `src/course` is clean except the generator. Below `src/ui`: **11** core files import SvelteKit (`$app/env`, `@sveltejs/kit`), **10** files are `.svelte.ts`, **3** import `@supabase/supabase-js`, **7** import Node's `fs` or `path`, **10** use `localStorage`, `document` or `window`, **5** call `fetch` |
| H2  | **Partly**               | 7 seams have a port; 3 are finished (see [PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md#what-is-there-today)). The database has none: **12** files name a table or database function **48** times, and `createClient` is called in **4** places                                                                    |
| H3  | **Browser yes, server no** | UI components call 9 service objects and decide little. On the server, **12** of the reader's **18** route files reach the database, and admission, limits and ownership are decided in route files beside HTTP parsing; **3** library files answer with SvelteKit's `error()` from inside the logic           |
| H4  | **No**                   | No app has a composition file. `PUBLIC_ANON_MODE` is checked **24** times in **10** files below `src/apps`; community picks its Realtime adapter from the environment; the time library's default source is a Supabase client nobody initialises; **8** reader library and route files read `$app/env`           |
| H5  | **No**                   | **73** test files use `vi.mock`. **31** stand in for the database or its client, **33** mock `$app`, **18** swap Svelte state for `tests/bdd/support/runes-stub.ts`, and **19** test modules use the hand-written Supabase query recorder                                                                        |
| H6  | **Partly**               | dependency-cruiser holds the layers, the areas and 11 named rules, with **3** distinct exceptions on file. Nothing states H1, H3 or H4 in general: each existing rule guards one seam                                                                                                                             |

By area, about 35,000 lines of product code:

| Area           | Lines  | Role in a hexagon                         | State                                                                                                                                                                              |
| -------------- | ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/course`   | 9,150  | Core: the course model and its rules       | `types`, `model`, `rules` and `quiz` are pure. `generator` (1,700 lines) and the scaffolder call `node:fs`                                                                           |
| `src/platform` | 5,200  | Core: identity, roles, clock, logging     | `identity`, `logger` and `runtime` are pure. `rbac` holds pure rules and Svelte state in one file and reaches the database. `runes` and `metrics` wrap a technology                |
| `src/services` | 5,850  | Core: what Tutors does with a course      | Rules, Svelte state, `$app/env`, Supabase and `localStorage` share files. `realtime` is a clean port; `realtime-supabase` and `identity/sveltekit` are clean adapters               |
| `src/ui`       | 7,250  | Drivers: components                       | Right role already. `themes` holds a service object that `src/services/course` imports, the oldest exception on file                                                                |
| `src/apps`     | 7,950  | Drivers and composition roots             | The reader's `lib/server` (1,400 lines) is an application layer in all but name, written against `SupabaseClient` and SvelteKit                                                     |

### What is already hexagonal, and should be the model

- **`@tutors/course-rules`.** `FileSystemPort` in `src/ports.ts`, an in-memory adapter beside it, the disk
  adapter chosen by the CLI, and a rule (`course-rules-no-file-system`) that holds it. The same rules run
  byte-identical in the CLI, the validator and the reader's wizard.
- **`@tutors/identity`.** Contracts with no imports, Better Auth only in `@tutors/identity-sveltekit`, chosen
  by the reader's `hooks.server.ts`, held by `identity-provider-only-in-adapter`.
- **`@tutors/realtime`.** A port with behaviour, an offline adapter beside it and a Supabase adapter in its own
  package.
- **`src/apps/reader/src/lib/server/api/authorization.ts`.** 200 lines that decide who may do what to a
  course. It takes `fetch`, `now`, the allowed hosts and the admins as arguments and imports only the role rules of
  `@tutors/rbac`.
  `access.ts` beside it is the 41-line SvelteKit adapter that reads the environment and turns a refusal into
  a status. That pair is the shape gap 2 gives every route.
- **`rune()` in `@tutors/runes`.** Services below `src/ui` do not use `$state` themselves: only two files do
  (`runes` itself and one class in community). The other eight `.svelte.ts` files call `rune(initial)` and
  read `.value`, which is why a plain box can stand in for it in 18 tests. The core is one small interface
  away from not needing Svelte at all.

## The target shape

No rings and no new layer system. The hexagon is the areas, read from the left, with one area added for
technology:

```
course ← platform ← services ← ui ← adapters ← apps
└────────── core ──────────┘  drivers  driven   composition
```

```mermaid
flowchart LR
  subgraph drivers["Drivers"]
    ui["src/ui<br/>components"]
    routes["src/apps/*/src/routes<br/>pages and API routes"]
    cli["src/apps/cli<br/>commands"]
  end
  subgraph core["Core: decides, names no technology"]
    services["src/services<br/>use cases, state, ports.ts"]
    platform["src/platform<br/>identity, roles, clock, cells"]
    course["src/course<br/>model, rules, generator"]
    services --> platform --> course
  end
  subgraph driven["src/adapters: one package per technology"]
    supabase["supabase<br/>browser + server"]
    auth["better-auth"]
    browser["browser<br/>fetch, localStorage"]
    node["node<br/>fs, zip"]
    svelte["svelte<br/>reactive cells"]
    prom["prometheus"]
  end
  compose["src/apps/*/src/lib/compose.ts<br/>the only place an adapter is chosen"]
  ui --> services
  routes --> services
  cli --> course
  driven -- "implements ports of" --> core
  compose --> driven
  compose -- "configures" --> core
```

Putting `adapters` between `ui` and `apps` makes the existing area rule do the work of H4 with no new rule:
an area imports only from its left, so the core and the components cannot import an adapter, an adapter can
import the port it implements, and only an app can import both.

### What goes where

| Kind                | Where                                              | What it may import                                                                              |
| ------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Rule or use case    | `src/{course,platform,services}/<pkg>/src/`        | Its own area and those to its left; libraries that only compute (see below)                     |
| Driven port         | `ports.ts` in the package that needs it            | Types only                                                                                      |
| Offline adapter     | `adapters/offline.ts` beside the port              | The port                                                                                        |
| Technology adapter  | `src/adapters/<technology>/`                        | The ports it implements, and its technology                                                     |
| In-memory adapter   | `tests/support/ports/`                             | The port. Never shipped, so no rule is needed to keep product code off it                        |
| Driver              | `src/ui`, an app's `routes/`, the CLI's `main.ts`  | The core's package entry points                                                                 |
| Composition         | `src/apps/<app>/src/lib/compose.ts` and the hooks  | Everything; it is the only code that reads the environment                                      |

**Libraries the core may use.** A library that takes values and returns values is not a technology in this
sense: `markdown-it`, `shiki`, `js-yaml`, `zod`, `fflate` and Marp turn text into text and run the same in a
test. What the core may not import is a framework (`svelte`, `@sveltejs/kit`, `$app`, `$env`), a client
(`@supabase/*`, `better-auth`, the Prometheus client), a Node built-in, or a global that reaches outside the
process (`fetch`, `localStorage`, `document`, `window`, `process.env`). `fetch` and the clock are passed in,
as `authorization.ts` already takes them.

**The packages in `src/adapters`,** one per technology, six in all:

| Package                     | Holds                                                                                                 | Comes from                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `supabase`                  | The one browser client and its adapters; under `./server`, the one service-role client and its adapters; Realtime | New (PORTS-AND-ADAPTERS PR 4), plus `src/services/community/realtime-supabase` (1 file) and the reader's `lib/server` database files |
| `better-auth`               | `@tutors/identity-sveltekit`, unchanged                                                                | `src/services/identity/sveltekit` (4 files)                                                      |
| `browser`                   | The reader API client over `fetch`, `readerTimeSource`, `localStorageProfile`                          | `src/services/data/src/client.ts`, parts of `src/services/time` and `src/services/identity/connect` |
| `node`                      | `diskCourse`, zip writing, the generator's file access                                                 | `src/course/creation/src/course-fs.ts`, `src/course/generator/src/utils/file-utils.ts`             |
| `svelte`                    | `rune`, as the reactive implementation of the cell port                                                | `src/platform/runes` (1 file)                                                                    |
| `prometheus`                | `@tutors/metrics`, unchanged                                                                           | `src/platform/metrics` (4 files)                                                                 |

Three are new (`supabase`, `browser`, `node`). The rest are four existing packages moved, ten files between
them, with `realtime-supabase` becoming part of `supabase`.

## Closing the four gaps

### Gap 1: the database behind ports

[PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md) stands as written: `LockStore`, `ActivityReader`,
`CatalogueReader`, `LiveClaims` and `ReaderStore`, an offline adapter as every default, anonymous mode as a
composition choice, a contract suite per port. Three things change if this document is approved:

- `@tutors/supabase` is created in `src/adapters/supabase`, not `src/services/supabase`, and the two rules
  that listed adapter folders by name (`adapters-only-in-composition-roots` and the `pathNot` of
  `database-client-only-in-adapters`) become the area rule and one path.
- The reader's service-role adapter goes in `@tutors/supabase/server`, not in the app. That answers its open
  question 1: once the use cases leave the app (gap 2), nothing is left there for the adapter to sit beside.
- Its PRs 8 and 9 (the reader's server) are replaced by the three PRs of gap 2, which do the same moves and
  take the rules out of the routes on the way.

### Gap 2: an application layer for the reader's server

This is the gap the earlier design did not cover, and the one with the most at stake. The whiteboard route
today, shortened:

```ts
// src/apps/reader/src/routes/api/whiteboard/+server.ts (today)
async function requireBoardSave(courseId: string, user: SessionUser, body: Record<string, unknown>) {
  const allowed = await admitted(user, courseId);
  if (allowed === null) error(404, "No published course has this id");
  if (!allowed) error(403, "This course's whiteboards are open to its enrolled students");
  const route = check.loRoute(body.route);
  if (body.shared === true || !route) return;
  if (!(await personalWhiteboardAllowed(requireDb(), whiteboardRoomId(courseId, route, user.login), user.login))) {
    error(409, `You already have ${MAX_PERSONAL_WHITEBOARDS} personal whiteboards; this one was not saved`);
  }
}
```

Who a course admits, what a personal board is and how many a student may hold are Tutors' rules. They sit in a
file that also reads query strings, and they can only be tested by building a `RequestEvent`, standing in for
SvelteKit's `error` and recording Supabase queries.

**The use cases move to `src/services/data`,** next to the API contract they implement
(`contract.ts` is already there), as plain functions that take what they need and return what happened:

```ts
// src/services/data/src/usecases/whiteboards.ts (proposed)
export type SaveBoard = { saved: true } | { saved: false; why: "no-such-course" | "not-admitted" | "too-many-boards" };

export async function saveBoard(deps: { store: ReaderStore; admits: Admits }, user: Actor, save: WhiteboardSave): Promise<SaveBoard> {
  const admitted = await deps.admits(user, save.courseId);
  if (admitted === null) return { saved: false, why: "no-such-course" };
  if (!admitted) return { saved: false, why: "not-admitted" };
  const room = boardRoom(save, user);
  if (room.personal && !(await deps.store.holdsBoard(user.login, room.id)) && (await deps.store.boardCount(user.login)) >= MAX_PERSONAL_WHITEBOARDS) {
    return { saved: false, why: "too-many-boards" };
  }
  await deps.store.saveBoard(room.id, save.elements);
  return { saved: true };
}
```

```ts
// src/apps/reader/src/routes/api/whiteboard/+server.ts (proposed)
export const PUT: RequestHandler = async ({ request, locals }) => {
  const user = await requireUser(locals);
  const save = parse.whiteboardSave(await readJson(request, MAX_WHITEBOARD_SAVE_BYTES));
  return answer(await saveBoard(locals.app, user, save), { "no-such-course": 404, "not-admitted": 403, "too-many-boards": 409 });
};
```

- A use case returns a result, never a `Response` and never a thrown HTTP error. One helper in the reader,
  `answer`, maps a result to a status, so the table of statuses is in the route where an API reader looks.
- The route keeps what is HTTP: the session, body size limits, parsing, status codes, rate limiting.
- `ReaderStore` is the driven port, in `src/services/data/src/ports.ts`. `hooks.server.ts` puts the composed
  dependencies on `event.locals.app`, per request, so no server module holds state.
- `authorization.ts` moves as it is: it is already this shape. Moodle sync takes `fetch` and its settings as
  arguments instead of reading `$app/env/private`.
- Status codes, bodies and messages do not change. The existing route tests and the BDD steps for server data
  access run unchanged against the in-memory store, which is the proof.

After it, the reader's `lib/server` holds HTTP helpers only, and a test of "a student holds at most 50
personal whiteboards" is four lines against a `Map`.

### Gap 3: the browser's core without Svelte or SvelteKit

Four separate things tie the browser's core to its framework. Each has its own small fix.

**Reactive state.** The core keeps state in `rune()`, a box whose `.value` Svelte tracks. A true core cannot
import Svelte, but it does need its state to be observable, so that is the port:

```ts
// src/platform/runtime/src/cell.ts (proposed)
export interface Cell<T> { value: T }
export type CellFactory = <T>(initial: T) => Cell<T>;
let make: CellFactory = (initial) => ({ value: initial });
export const setCellFactory = (factory: CellFactory) => { make = factory; };
export const cell: CellFactory = (initial) => make(initial);
```

`rune` in `src/adapters/svelte` is the reactive implementation. Each app gets a two-line `src/lib/cells.ts`
that calls `setCellFactory(rune)`, and its hooks import that file first, before any module that creates a
cell. The core's `.svelte.ts` files become `.ts`, tests get plain boxes with no stand-in module, and the 18
`runes-stub` mocks go. Nothing changes for a component: it reads `.value` as it does now. On the server the
plain box is what `$state` already compiles to.

**Shared state in the wrong place.** `@tutors/runes` also holds the current course, the current learning
object, whether the user is an educator and the content locks, imported by 58 files. That is core state kept
in the Svelte package. It moves to the packages that own it (`@tutors/course`, `@tutors/rbac`,
`@tutors/connect`); the page-only cells (lab step, notebook cell, animation delay) move to `src/ui`. The
change in the 58 files is the import path.

**The environment.** 11 core files import `$app/env` to ask whether the mode is anonymous or where Supabase
is. With composition in the apps, the core is told instead: gap 1 removes 19 of the 24 anonymous-mode checks,
and the rest (the data API client, the code themes, connect) take a value from `compose.ts`.

**The browser itself.** `connect.svelte.ts` uses `localStorage` and `window` 12 times, presence reads
`document.hidden`, and two Svelte actions (copy-code and Mermaid) sit in `src/services/course`. Storage goes
behind the `ProfileStore` port that already exists and is half used; page visibility is passed in as a
function; the two actions move to `src/ui`, where actions belong. The same PR passes the icon library into
`lo-tree.ts` instead of importing `themes`, which removes the oldest exception on file.

Service objects stay as they are: `presenceService`, `courseService` and the others remain module objects that
an app configures once (`configureCommunity({ … })`). Replacing them with factories built in `compose.ts` is
the purist form, and it would touch 66 imports for no gain a test can see, since a configured module is as
easy to hand an in-memory adapter as a constructed one.

### Gap 4: the course tools on a file-system port

`@tutors/course-rules` already reads and writes a course only through `FileSystemPort`. The generator beside
it does not: six of its files import `fs` or `path`, and `file-utils.ts` alone has about 35 lines that call
`fs`, to read YAML and text, to copy and to zip. The generator's entry point takes a
`FileSystemPort` for the course and one for the output; the pure text helpers stay where they are; copying
and zipping move to `src/adapters/node`; the three CLI `main.ts` files become the composition roots they
nearly are. `pnpm check:generator-diff` compares the output byte for byte with the golden course and is the
proof.

The gain is that the generator could then run where the rules already run (in a browser, in Studio, in a
test without a temporary folder). Nothing needs that today, which is why this gap is last.

## How it is enforced

The rules land first, with today's violations as baseline lines that may only shrink. Six checks, five of them
small:

| Check                               | Tool                                       | Says                                                                                                                                                              | Baseline today                       |
| ----------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `area-*` with `adapters` added      | dependency-cruiser (exists)                | The core and `src/ui` never import `src/adapters`; only apps do. This is H4                                                                                        | 3 files (community picking Realtime) |
| `core-no-framework`                 | dependency-cruiser                         | `src/{course,platform,services}` does not import `svelte`, `@sveltejs/kit`, `$app` or `$env`                                                                       | 12 files                             |
| `core-no-technology`                | dependency-cruiser                         | The same paths do not import `@supabase/*`, `better-auth`, the Prometheus client or a Node built-in. Counts type-only imports                                       | 10 files                             |
| `ports-import-only-types`           | dependency-cruiser                         | A `ports.ts` imports types only                                                                                                                                    | 0                                    |
| Core globals                        | ESLint `no-restricted-globals`, core paths | No `fetch`, `localStorage`, `document`, `window`, `process` in the core: dependency-cruiser cannot see a global                                                     | 13 files                             |
| Source tests                        | vitest in `tests/architecture`             | A table or database function is named only under `src/adapters/supabase`; no `.svelte.ts` below `src/ui`; a `+server.ts` imports no adapter and no `ports.ts`       | 12, 10 and 12 files                  |

Each rule's message names the import, where the code should go and how to test it without the technology, as
the examples in [PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md#how-the-rule-is-enforced) do, and each gets a
negative fixture in `tests/architecture/fixtures`. `no-database-client-in-browser-code`,
`identity-provider-only-in-adapter` and `course-rules-no-file-system` become special cases of the two core
rules and are removed in the closing PR.

## The programme

Each PR ships on its own, changes nothing a user sees, and stays under about 60 files. "P n" is a PR of
[PORTS-AND-ADAPTERS.md](PORTS-AND-ADAPTERS.md#the-migration-in-small-pull-requests), unchanged unless noted.

| #   | PR                                              | What it does                                                                                                                                                              | Removes                                                                                         | Files (est.) |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------ |
| 1   | **Rules and the guide** (P1, widened)           | The six checks with their baselines and fixtures; `docs/guides/PORTS.md`                                                                                                   | Nothing yet: the coupling stops growing                                                         | ~16          |
| 2   | **The `adapters` area**                         | `adapters` joins the area rule; `realtime-supabase`, `identity/sveltekit` and `metrics` move in (9 files and their paths in configs, floors and the architecture document) | The by-name exceptions in two rules                                                             | ~25          |
| 3   | Split `supabase-client.ts` (P2)                 |                                                                                                                                                                           | Connect and analytics stop importing the database module                                        | ~20          |
| 4   | `LockStore` (P3)                                |                                                                                                                                                                           | 2 of the 3 exceptions on file                                                                   | ~14          |
| 5   | `@tutors/supabase` and `compose.ts` (P4)        | Created in `src/adapters/supabase`; one `compose.ts` per app                                                                                                               | Community no longer creates a client                                                            | ~34          |
| 6   | `CatalogueReader` (P5)                          |                                                                                                                                                                           | 2 tables and 1 function out of community                                                        | ~15          |
| 7   | `ActivityReader` and Realtime's choice (P6)     |                                                                                                                                                                           | 12 anonymous-mode checks; community's last Supabase import                                      | ~30          |
| 8   | Time: offline by default (P7)                   |                                                                                                                                                                           | One `createClient`                                                                              | ~12          |
| 9   | **Server: learner use cases**                   | `ReaderStore`, `locals.app`, `answer`; analytics, presence, visit, me, profile and time become use cases in `src/services/data`; `@tutors/supabase/server` with one client | A duplicate client; `SupabaseClient` out of the routes                                          | ~35          |
| 10  | **Server: whiteboards, locks, enrolment**       | Admission, ownership and limits leave the routes; `authorization.ts` moves as it is                                                                                        | The last rules decided in a route file                                                          | ~25          |
| 11  | **Server: Moodle and Live claims**              | Moodle sync takes `fetch` and settings; `LiveClaims`                                                                                                                       | The reader's last table names and `$app/env` reads outside `compose.ts`                          | ~25          |
| 12  | **Cells**                                       | `Cell` in `@tutors/runtime`; `rune` becomes its Svelte factory in `src/adapters/svelte`; 9 core `.svelte.ts` files become `.ts`                                             | 18 `runes-stub` mocks; Svelte below `src/ui`                                                     | ~35          |
| 13  | **Shared state to its owners**                  | Current course and learning object to `@tutors/course`, educator and locks to `@tutors/rbac`, the signed-in id to `@tutors/connect`; 58 import paths                         | Core state in a Svelte package                                                                  | ~60          |
| 14  | **The environment out of the core**             | The data API client, code themes and connect take values from `compose.ts`; the client and `readerTimeSource` move to `src/adapters/browser`                               | The last `$app` imports below `src/ui`; most of the 33 `$app` mocks                              | ~20          |
| 15  | **The browser out of the core**                 | `localStorage` behind `ProfileStore`; visibility passed in; two actions to `src/ui`; icons passed to `lo-tree.ts`                                                           | The last exception on file (`course` → `themes`)                                                | ~20          |
| 16  | **Generator: reads through the port**           | Course reading through `FileSystemPort`; `src/adapters/node` with `diskCourse`                                                                                             | `fs` out of the generator's reading                                                             | ~25          |
| 17  | **Generator: writes through the port**          | Output, copying and zipping through the port; the CLI `main.ts` files compose                                                                                              | `node:` out of `src/course`                                                                     | ~15          |
| 18  | **Close**                                       | Empty baselines; the three special-case rules removed; ARCHITECTURE, AGENTS, CONTRIBUTING and the area READMEs describe what was built; this document and PORTS-AND-ADAPTERS become one guide | The last baseline lines                                              | ~12          |

PR 1 goes first and PR 2 second. After them 3, 4, 8, 9, 12 and 16 are independent of each other; 5 follows 4,
6 follows 5, 7 follows 3 and 6, 10 and 11 follow 9, 13 follows 12, 14 follows 5 and 7, 15 follows 13, and 17
follows 16.

| Measure                                                        | Today | After |
| -------------------------------------------------------------- | ----- | ----- |
| Core files importing Svelte or SvelteKit                       | 12    | 0     |
| Core files importing a database client or a Node built-in      | 10    | 0     |
| Core files using `fetch`, `localStorage`, `document`, `window` | 13    | 0     |
| Files naming a table or database function outside an adapter   | 12    | 0     |
| Route files that reach the database                            | 12    | 0     |
| `PUBLIC_ANON_MODE` checks below `src/apps`                     | 24    | 3 (components deciding what to show) |
| Exceptions in `known-violations.txt`                           | 3     | 0     |
| Test files replacing a module to stand in for the database     | 31    | 0 outside the adapters' contract tests |
| Test files mocking `$app`                                      | 33    | those that test an app's own routes and hooks |
| Test files swapping in `runes-stub`                            | 18    | 0     |
| Areas / packages                                               | 5 / 37 | 6 / 40 |

### Stopping points

| Stop after | What is true                                                                                         | What is still untrue                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| PR 8       | Ports and adapters for the database: the earlier design, complete                                     | H3 on the server; H1 for Svelte, `$app` and the generator                                              |
| PR 11      | **Hexagonal wherever there is I/O that matters**: every rule about data is testable on a `Map`         | H1 for Svelte state and `$app` in the browser's core, and for the generator. Two documented exceptions |
| PR 15      | Hexagonal for everything that runs in the reader, the catalogue, Live and Time                         | H1 for the generator only                                                                              |
| PR 18      | All six properties, enforced, with empty baselines                                                    | Nothing                                                                                                |

## What a hexagonal Tutors does not need

A hexagon is a dependency direction, not a folder tree or a ceremony. The following were in #482 or are
commonly bundled with the name, and this design leaves each out on purpose:

- **Ring folders** (`domain`, `application`, `adapters/{driven,driving}`). The areas already are the rings.
  230 of #482's 254 renames were this move.
- **A package per adapter.** One per technology, six in all.
- **Ports with nothing outside behind them.** No `Clock` port (`now()` has its seam), no event bus, no
  renderer port for libraries that only compute.
- **Use-case classes, command objects and a dependency-injection container.** A use case is a function that
  takes its dependencies as its first argument.
- **Factories in place of the service objects.** Covered under gap 3.
- **Mapping types at every boundary.** The API contract types are the use cases' inputs; an adapter maps rows
  to those types and nothing else maps anything.
- **Branded ids, the access-policy rewrite and the vocabulary work.** Each may be worth doing; none is
  architecture, and each is its own proposal.

## Risks and cost

- **Composition order for cells.** A service object creates its cells when its module loads. If an app's
  hooks import a service before `cells.ts` sets the factory, those cells are plain boxes and the page never
  updates. It fails loudly (nothing on the page reacts, and every e2e test that waits for a change fails),
  and a conformance test asserts that `cells.ts` is the first import of each app's hooks and imports nothing
  but the factory and its setter.
- **A forgotten composition is silent** for data: an unconfigured package gets offline adapters. `compose.ts`
  logs what it chose at start, and a conformance test builds each app's adapters from a configured
  environment and asserts the real ones were chosen.
- **Answers must not change.** Gap 2 rewrites how every API route reaches its status code. The route tests,
  the BDD steps and the e2e stack assert the statuses and bodies today and run unchanged; PRs 9 to 11 add no
  behaviour and change no message.
- **Paths in baselines.** 157 mutation floors, the coverage floors and EARS Rules name files. Every PR that
  moves a file updates its keys in the same PR, as the restructure did.
- **Open pull requests.** 25 are open. The PRs here are small and ordered so each moves few files; PR 13
  (58 import paths) is the one to land in a quiet week.
- **One more area, three more packages.** The restructure's aim was a smaller surface. `src/adapters` adds a
  top-level folder, and in return the question "where does this technology live?" has one answer and the
  rule that guards it is the one contributors already know.
- **Bundle size.** `@tutors/supabase` must not reach the validator, which uses no database. Only an app that
  composes an adapter imports it, and the bundle budgets show it if that slips.
- **Cost.** 18 PRs and about 435 files, most of them tests that get shorter, no database migration, no change
  a user sees, and no freeze: each PR lands alongside other work.

## Decisions for Leigh

1. **How far.** All 18 PRs, or stop at one of the [stopping points](#stopping-points)? Recommended: approve
   through PR 11 now, and PRs 12 to 15 when those have landed.
2. **A sixth area.** `src/adapters`, between `ui` and `apps` (recommended: the area rule then enforces H4 by
   itself), or leave technology packages where they are in `src/services` and `src/platform` and list them by
   name in the rules, keeping rung 10's five areas?
3. **Where the server's use cases live.** `src/services/data`, beside the API contract (recommended: the
   reader app is then routes and composition only), or `src/apps/reader/src/lib/server/core`, held by a path
   rule, which moves fewer files?
4. **Svelte state in the core.** The `Cell` port (recommended: PR 12 is about 35 files and removes 18 mocks),
   or accept `rune()` in the core as a documented exception to H1?
5. **The generator.** In the programme as PRs 16 and 17, or left as the one stated exception until it next
   needs work?
6. **Still open from PORTS-AND-ADAPTERS.md:** in-memory adapters in `tests/support/ports` or exported for
   `pnpm dev:signed-in` (its question 3); deleting the time library's Supabase source (4); the three unused
   ports in `src/course/types/src/ports.ts` (5); which EARS Rule ids the new rules take (6). Its questions 1,
   2 and 7 are answered by decisions 2, 3 and 5 here.

## Appendix: how the numbers were measured

All on `5042b993`, from the repository root, over `.ts` and `.svelte` files under `src/`, excluding
`node_modules`, build output, `static` and test files unless stated. The dependency-cruiser baselines are
counts of files found by the `grep` for the same import, not a run of the proposed rules: the measurement was
made on a checkout without an installed `node_modules`. PR 1 replaces them with the rules' own output.

```bash
G='--include=*.ts --include=*.svelte --exclude-dir=node_modules --exclude-dir=.svelte-kit --exclude-dir=build --exclude-dir=static'
CORE='src/course src/platform src/services'

# core files importing SvelteKit (13, of which 2 are in adapter packages: identity/sveltekit, metrics), and Svelte itself (1)
grep -rlE "from ['\"](\\\$app/|\\\$env/|@sveltejs/kit)" $CORE $G | grep -v test
grep -rlE "from ['\"]svelte(/[^'\"]*)?['\"]" $CORE $G | grep -v test

# .svelte.ts files below src/ui (10), and the ones that use $state, $derived or $effect themselves (2)
find $CORE -name "*.svelte.ts" -not -path "*/node_modules/*"
grep -rlE "\\\$(state|derived|effect)\b" $CORE $G | grep -v test

# core files importing supabase-js (3, excluding realtime-supabase), and all importers (9)
grep -rlE "from ['\"]@supabase/" src $G | grep -v test

# files in src/course importing fs or path (13: 7 core, 5 CLI entry points and prompts, 1 disk adapter)
grep -rlE "from ['\"](node:)?(fs|path|fs/promises)['\"]" src/course $G | grep -v test

# core files using browser globals (10: the 13 listed less identity/sveltekit, an adapter, and two generator
# files that only write the word into the HTML they emit), and calling fetch (5); 13 files in the union
grep -rnE "\b(localStorage|sessionStorage|document\.|window\.|navigator\.)" $CORE --include=*.ts | grep -vE "test|:\s*(\*|//)" | cut -d: -f1 | sort -u
grep -rnE "(^|[^.A-Za-z_])fetch\(" $CORE --include=*.ts --exclude-dir=node_modules | grep -vE "\.test\.|:\s*(\*|//)" | cut -d: -f1 | sort -u

# tables and database functions named in source (12 files, 48 names); createClient sites (4)
git grep -c -E "\.(from|rpc)\(\s*[\"'][a-zA-Z_-]+[\"']" -- src ':!**/static/**'
grep -rnE "createClient\(" src $G | grep -v test

# PUBLIC_ANON_MODE below src/apps (24 in 10 files)
grep -rcE "PUBLIC_ANON_MODE" src/course src/platform src/services src/ui $G | grep -v ":0$"

# reader route files (18), those reaching the database (12), library files answering with SvelteKit's error() (3), files reading $app/env (8)
find src/apps/reader/src/routes -name "+server.ts" | wc -l
grep -rlE "requireDb|serviceClient|serviceSupabase|lib/server/api/store|readTimeRows" src/apps/reader/src/routes | wc -l
grep -rlE "from ['\"]@sveltejs/kit['\"]" src/apps/reader/src/lib
grep -rlE "\\\$app/env" src/apps/reader/src/lib src/apps/reader/src/routes | wc -l

# files importing each service object from src/ui and src/apps (66 in all), and importers of @tutors/runes (58)
for s in presenceService liveService analyticsService catalogueService courseService markdownService tutorsConnectService themeService rbacService; do grep -rlw "$s" src/ui src/apps $G | grep -v test | wc -l; done
grep -rlE "from ['\"]@tutors/runes['\"]" src $G | grep -v test | wc -l

# test files using vi.mock (73); standing in for the database (31); mocking $app (33); using runes-stub (18); on the Supabase recorder (19)
grep -rlE "vi\.(mock|doMock)\(" tests src $G | wc -l
grep -rlE "vi\.(do)?[mM]ock\(['\"][^'\"]*(supabase|service-client)" tests src $G | wc -l
grep -rlE "vi\.(do)?[mM]ock\(['\"]\\\$app" tests src $G | wc -l
grep -rl "runes-stub" tests src --include=*.ts | wc -l
grep -rl "supabase-recorder" tests --include=*.ts | wc -l

# mutation floors (157) and open pull requests (25)
node -e "console.log(Object.keys(require('./tests/mutation/nightly-mutation-floors.json').files).length)"
gh pr list --state open --limit 100 --json number --jq length
```

Lines per area are the line counts of the same files, summed per folder under `src/`.
