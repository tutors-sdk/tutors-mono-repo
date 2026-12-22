# Student data through the reader's server

Tutors signs people in with Better Auth, so Supabase never sees who is calling: every browser request
arrives as `anon`, with the key every page ships. Row-Level Security cannot tell one student from
another, and the policies `20260924_enable_rls_public_tables.sql` added let any row through. This
guide describes how that is being closed: writes, and reads of personal data, move to SvelteKit
server routes that check the verified identity (locals.actor) and use a private `service_role` key. The contract
step that removes the old anon access is `operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql`,
applied once no older pod or tab uses it (see [Release order](#release-order) and
[Rehearsal and rollout](#rehearsal-and-rollout)).

The behaviour is specified as EARS Rules in
[`tests/bdd/features/shared/server-data-access.feature`](../../tests/bdd/features/shared/server-data-access.feature)
(Rules 0065 to 0075) and proved by `pnpm test:bdd`: the scenarios call the real route handlers and
the real browser services, with only the session, the database and the course host stood in.

## The data API: the seam

Browser packages no longer talk to the database for anything personal. They talk to a typed data
API: [`@tutors/data-api`](../../src/services/data/src/contract.ts) holds what each route takes
and returns, and the one client (`dataApi`) the community, connect, RBAC and whiteboard code call.
The server side implements that contract; nothing in a browser package knows which database is
behind it, so leaving Supabase changes this layer and the routes, and no browser package.

Two checks keep the seam honest:

- `no-database-client-in-browser-code` (`tools/config/.dependency-cruiser.cjs`, run by `pnpm test:runway`):
  browser code may not import `@supabase/supabase-js`. The exceptions are the anon client factory
  used for Realtime channels and public reads (`src/services/community/src/utils/supabase-client.ts`),
  server-only files, and type-only imports.
- `tests/architecture/browser-data-access.test.ts`: what browser code does with that anon client is
  limited to reading the public tables (`tutors-connect-courses`, `tutors-connect-latest`,
  `tutors_content_locks`), inserting into `app_errors`, and calling `get_student_count` and
  `get_error_counts`, plus `realtime_watch` for public Live watcher registration. The publisher's budget claim stays in `live-activity.server.ts`, which SvelteKit cannot bundle into the browser. Anything else belongs behind a route.

**The reader is the data API's host for now, and that is temporary.** The routes live in the reader
because it is the app with Better Auth. The time dashboard calling the reader for its data is the smell
that says so: on OpenShift the data API wants to be its own pod, with the reader, time and live
apps as clients (#325). Moving it is a deployment change, not a browser one, because of the
contract above.

## The routes

All in the reader for now, under `src/apps/reader/src/routes/api/`. The helpers they share are in
`src/apps/reader/src/lib/server/api/`.

| Route | Who may call it | What it does |
| --- | --- | --- |
| `POST /api/analytics` | a signed-in student | a page load (`kind: "page-load"`) or a 30-second tick (`kind: "tick"`): learning record and calendar row, under the session's login |
| `GET`, `PUT`, `PATCH /api/me` | a signed-in user | their own `tutors-connect-users` row: read sentiment and status; create or refresh on sign-in (name, email, avatar from the session); change sentiment or online status |
| `GET`, `PUT /api/profile` | a signed-in user | their own course-visit history in `tutors-connect-profiles` |
| `GET /api/home` | a signed-in user | their progress in each course of their profile: learning objects opened out of those the course's tutors.json publishes, and the last one opened; `null` for a course whose host cannot be read (Rules 0076 to 0079); and which of those courses they teach (Rule 0154) |
| `GET`, `PUT`, `DELETE /api/bookmarks` | a signed-in user | their own bookmarks in `tutors_bookmarks`; a bookmark must name a learning object the course's tutors.json publishes, and takes its title and type from there (Rules 0150 to 0153) |
| `POST /api/courses/visit` | anyone viewing a course | counts a visit in the public catalogue; the course must be published, and its title, credits and privacy come from its tutors.json |
| `POST /api/presence` | a signed-in student who shares presence | the latest learning object in `tutors-connect-latest`; the user in the payload is replaced with the session's |
| `PUT`, `DELETE /api/locks` | an educator of the course | lock, unlock or remove a lock in `tutors_content_locks` |
| `GET`, `PUT /api/whiteboard` | reading a shared board: anyone; a personal board or saving: a signed-in user | a whiteboard learning object's saved scene; personal rooms have a separate namespace derived from the session |
| `GET /api/time/[courseId]` | a signed-in user; the time dashboard's origin with the reader's cookie | a course's time rows (`start` / `end` optionally bound calendar reads): all of them for an educator, otherwise the viewer's own and classmates pseudonymised |

Common to the data routes added by this change:

- **Identity comes from the session**, never from the body. A request that names another student is
  stored under the caller's own login (Rule 0072). No session: 401 before any row is read (Rule 0071).
- **Writes accept only `application/json`.** A cross-site page cannot send that without a CORS
  preflight, and the write routes answer none, so only the reader's own pages can write. SvelteKit's
  own origin check turns away cross-site form posts (`tests/security/mutating-routes.txt`).
- **Input is checked** (`validate.ts`): course ids, routes, sentiments, calendar days (the browser's
  local day, within a day of the server's), body sizes.
- **503 without a key.** When `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` is not set (local development,
  anonymous mode) the routes answer 503 and the browser carries on without saving.

## Who may do what: one authorization module

The data routes above use one question, `can(actor, action, resource)`, in
`src/apps/reader/src/lib/server/api/authorization.ts`. Actions are the RBAC permissions
(`content:lock`, `analytics:view`, ...) and a role's permissions come from the RBAC package's table
(`src/platform/rbac/src/permissions.ts`), the same one the browser uses. A login's role in a
course is `educator` when the course's `enrollment.yaml` lists it under `educators` (read from the
course's published `tutors.json`) or when it is in `PRIVATE_TUTORS_ADMINS`; otherwise `student`.
The course-scoped enrollment, lock and Moodle routes already on main retain their shared
`requireEducator()` check against the published enrollment (Rules 0372, 0631 and 0634).
Content-lock controls use `PUT /api/courses/:courseid/locks`; the legacy `/api/locks` routes remain
protected by `can()` for compatibility.

The course read is cached for five minutes. **If the course's host cannot be read** (network error,
timeout, 5xx, a broken tutors.json), the module does not guess:

- with a copy read within the last hour, it decides from that copy (Rule 0074), so a short Netlify
  outage does not stop educators; a removed educator keeps their rights for at most that hour while
  the host is down, and loses them at the first successful read after five minutes;
- without one, it says it cannot tell, and the route answers **503** "could not read who teaches
  this course", never a 403 that would claim the user is not an educator (Rule 0073).

A course with no `enrollment.yaml` has no educators, so nobody sees its students' time by name
until one is added. The server fetches tutors.json only from `https://<id>.netlify.app` or a host in
`PRIVATE_COURSE_HOSTS`, never from a URL in a request.

## The time and live dashboards

The time dashboard (`src/apps/time`) has no sign-in and no database key for reading. It reads each
course from the reader's `GET /api/time/<courseId>` with `credentials: "include"`
(`src/apps/time/src/lib/time-source.ts`, `readerTimeSource` in `src/services/time`). The reader's
session cookie is `SameSite=Lax` and host-only; the browser sends it because the time app and the
reader are the same site (`*.tutors.dev`). Two settings make that work:

- the time app's `PUBLIC_READER_URL` must be the host people sign in to the reader at;
- the reader lists the time app's origin in `PRIVATE_API_ALLOWED_ORIGINS`, which is the only origin
  that gets CORS headers. A request from any other origin is refused before the database is touched.

A viewer who is not signed in to the reader gets a link to its sign-in page instead of data (the
calendar and lab layouts).

The reader's own "My time" page uses the same route. A student there sees their own rows, and their
classmates under pseudonyms with no name, avatar, sentiment or status, so the course medians still
work (Rule 0066). The pseudonyms are chosen to be **unlinkable**: a fresh random one per classmate
per answer, the same across the calendar and learning records of that answer, and different in the
next (Rule 0075). They follow neither row order nor alphabetical order, and a student cannot follow
"student-3" through a term to single a classmate out.

The live dashboard reads `tutors-connect-latest`, and the catalogue reads `tutors-connect-courses`
and the student count. The anon key can read the course list and the latest shared activity.
Presence sharing is on by default for signed-in students. They can turn it off in the profile menu.
The catalogue's student count now comes from
`get_student_count()`, which returns only the number (Rule 0070).

## The key, and the debt it carries

`PRIVATE_SUPABASE_SERVICE_ROLE_KEY` bypasses Row-Level Security completely, so a leaked key is
worse than the situation this change closes.

**This is the first cut, and it is debt.** With service_role, Row-Level Security no longer applies
underneath the routes: every query scopes itself by hand (`.eq("student_id", login)` and the
like), and one missed filter is a full leak of that table. The scenarios for Rules 0071, 0072 and
0066 test the scoping that exists, but they cannot prove a filter nobody wrote. The way out is one
of:

- a least-privilege Postgres role for the data API, granted exactly the tables and columns the
  routes use, instead of service_role; or
- minting a short-lived Supabase JWT per request from the verified identity (locals.actor) (`sub` = the GitHub
  login, plus a course role claim), so per-user RLS policies apply underneath and a missed filter
  returns nothing instead of everything.

- It is read only from `$app/env/private`, in `src/apps/reader/src/lib/server/api/service-client.ts`
  and `src/apps/reader/src/lib/server/supabase-service.ts`. SvelteKit refuses to bundle
  `$lib/server` modules for the browser.
- It is never a `PUBLIC_` variable, never in a ConfigMap. In Kubernetes it goes in the reader's
  `reader-tutors-app-oauth` Secret (see its `secrets.yaml.example`).
- If it equals the anon key, the reader logs an error and does not use it (the routes answer 503).

## Alignment with main

Moodle sync lives in the reader at `POST /api/courses/:courseid/moodle-sync`, behind its
educator check. The Time app has no sync endpoint or Moodle/service-role secrets; the operator
token proposed in #329 is superseded by this authenticated flow.

The routes use `locals.actor` from the Better Auth identity adapter and Kit 3's declared
`$app/env` variables. Analytics use `record_page_view` and `record_heartbeat` with the service
key, preserving main's atomic counters and its fallback when the functions are missing. The
Live publisher claims its budget with that same private key; watcher reports remain public.
Calendar date ranges reach the database query through the time API.

## Release order

**Release N (the one that ships this change): expand.**

1. Set `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` on reader, `PRIVATE_API_ALLOWED_ORIGINS` on
   reader, and `PUBLIC_READER_URL` on time.
2. Apply the pending migrations (`20261017000000` to `20261017000200`) as usual, then deploy the new
   reader and time pods. Everything in `operate/supabase/migrations` is safe to run before the new pods are
   up: nothing added by this PR removes what an older pod or tab uses.

**Release N+1: contract.** N was v17.1.0 for the browser code and v18.0.0 in CHANGELOG.md, so the
step contracts for v18.0.0. `operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql` (written as
`operate/supabase/contracts/revoke_anon_student_data.sql`) removes the anon and authenticated policies and grants
for personal data and for writes, and their access to the legacy and atomic student-counter functions;
the public catalogue, shared presence and lock reads remain.

3. Rehearse it against a copy of production ([Rehearsal and rollout](#rehearsal-and-rollout)).
4. Deploy the release's reader and time pods, then apply this migration once no v18.0.0 reader pod is
   serving: v18.0.0's enrollment export read `calendar` and `tutors-connect-users` with the anon key on
   the server, and this release reads them with the service_role key.
5. Once it has run, browser tabs opened before v17.1.0 must reload: their direct anon writes stop. Keep
   the current pods during any rollback rather than restoring the public write policies.

Until step 5 has succeeded on a database, that database still lets the anon key read and write the
tables the old code used.

## Rehearsal and rollout

For the person who applies `20261216000000_revoke_anon_student_data.sql`. The migration is one `DO`
block: it applies completely or not at all, a second run changes nothing, and it raises (changing
nothing) if anon or authenticated could still write, could still read a personal table, or would lose
a public read. `pnpm test:bdd` proves that on PGlite (Rules 0880 to 0884,
`tests/bdd/features/developer/anon-data-access.feature`); the steps below prove it on the real schema.

### 1. Inspect production, read only

Connect as a role that can read the catalogue and run everything inside `BEGIN READ ONLY; ... ROLLBACK;`.
Nothing here reads a student's row.

```sql
-- the tables it covers, their owner and Row-Level Security
SELECT c.relname, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('tutors-connect-users', 'tutors-connect-profiles', 'tutors-connect-latest', 'tutors-connect-courses',
    'learning_records', 'calendar', 'assignments', 'assignments_submissions', 'tutors_content_locks', 'whiteboard_scenes');

-- every policy on them
SELECT tablename, policyname, permissive, cmd, roles, qual, with_check
FROM pg_policies WHERE schemaname = 'public'
  AND tablename IN ('tutors-connect-users', 'tutors-connect-profiles', 'tutors-connect-latest', 'tutors-connect-courses',
    'learning_records', 'calendar', 'assignments', 'assignments_submissions', 'tutors_content_locks', 'whiteboard_scenes')
ORDER BY 1, 2;

-- table and column grants to the roles it changes, with who granted them
SELECT table_name, grantee, grantor, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC', 'service_role')
  AND table_name IN ('tutors-connect-users', 'tutors-connect-profiles', 'tutors-connect-latest', 'tutors-connect-courses',
    'learning_records', 'calendar', 'assignments', 'assignments_submissions', 'tutors_content_locks', 'whiteboard_scenes')
GROUP BY 1, 2, 3 ORDER BY 1, 2;
SELECT table_name, column_name, grantee, privilege_type FROM information_schema.column_privileges
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC')
  AND table_name IN ('tutors-connect-users', 'tutors-connect-profiles', 'learning_records', 'calendar');

-- the signatures, owners and grants of the four functions
SELECT p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proacl
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('get_count_learning_records', 'increment_calendar', 'record_page_view', 'record_heartbeat');

-- roles anon and authenticated are members of (privileges they could inherit)
SELECT m.rolname AS member, r.rolname AS member_of
FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
WHERE m.rolname IN ('anon', 'authenticated');
```

Record the answers with the release. Check that:

- `tutors-connect-courses`, `tutors-connect-latest` and `tutors_content_locks` each have a `SELECT` policy
  for anon or PUBLIC. If one is readable only through a policy for `ALL` commands, the migration stops
  rather than guess; add a `FOR SELECT TO anon USING (true)` policy first.
- every grant to anon, authenticated or PUBLIC was made by the role that will run the migration, or by
  the table's owner if that role is the owner. `REVOKE` removes only the grants of the role that runs it;
  the migration then finds the grant still there and stops, naming the role and table.
- `get_count_learning_records` and `increment_calendar` are listed with the signatures you expect. The
  migration finds them by name, every overload included.

### 2. Rehearse on a copy

Never on production. Restore a copy of production (a Supabase branch, or a dump restored into a
disposable Postgres with the Supabase roles) and, on the copy:

1. Apply every migration the release adds before this one, then this one:
   `psql "$COPY_URL" -v ON_ERROR_STOP=1 -f operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql`.
2. Apply it again; it must complete and change nothing.
3. Load `tests/data/anon-access/probe.sql` (it adds one `seed-...` row to each table of the copy) and run
   `SELECT * FROM access_probe.matrix() ORDER BY 1, 2, 3;`. Expect `refused` for anon and authenticated
   everywhere except `select` on the three public tables (`allowed` for anon), and `allowed` for
   service_role everywhere. Every probe is rolled back. Then `DROP SCHEMA access_probe CASCADE;`.
4. Point a reader of the release at the copy, with the copy's service_role key, and check that signing
   in, opening a course, a lock change by an educator, the enrollment export and the time dashboard work.

### 3. Release

1. Apply the release's other migrations before the deploy, as usual.
2. Deploy the release. Wait until every reader pod runs it; a v18.0.0 reader pod's enrollment export
   would answer 502 once the anon access is gone.
3. Apply this migration on production the way the rehearsal did. If it raises, it has changed nothing:
   read the role and table it names, fix the grant at its source, and run it again.

What people see: browsers of v17.1.0 and later notice nothing, because they read only the public
tables with the anon key and send everything else to the reader. A tab opened before v17.1.0 keeps
showing the course, but its saves (learning records, calendar time, presence, status, profile, locks)
fail until it is reloaded.

### 4. Check it on production, reading only

With the anon key, and only `GET`, against `$PUBLIC_SUPABASE_URL/rest/v1/`:

- `tutors-connect-users?select=github_id&limit=1`, and the same for `tutors-connect-profiles`,
  `learning_records`, `calendar`, `assignments`, `assignments_submissions` and `whiteboard_scenes`:
  each answers an error with code `42501` (permission denied), not rows.
- `tutors-connect-courses?select=course_id&limit=1`, `tutors-connect-latest?select=course_id&limit=1` and
  `tutors_content_locks?select=course_id&limit=1` answer 200.

Never send a `POST`, `PATCH` or `DELETE` to production to test a write. Check the writes in the
catalogue instead, read only: every row of this query must be `false`.

```sql
SELECT r AS role_name, t AS table_name, op,
  has_table_privilege(r, format('public.%I', t), op) AS allowed
FROM unnest(ARRAY['anon', 'authenticated']) r,
  unnest(ARRAY['tutors-connect-users', 'tutors-connect-profiles', 'tutors-connect-latest', 'tutors-connect-courses',
    'learning_records', 'calendar', 'assignments', 'assignments_submissions', 'tutors_content_locks', 'whiteboard_scenes']) t,
  unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
WHERE to_regclass(format('public.%I', t)) IS NOT NULL
UNION ALL
SELECT r, p.oid::regprocedure::text, 'EXECUTE', has_function_privilege(r, p.oid, 'EXECUTE')
FROM pg_proc p, unnest(ARRAY['anon', 'authenticated']) r
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('get_count_learning_records', 'increment_calendar', 'record_page_view', 'record_heartbeat');
```

Then repeat the policy query from step 1: no policy on these tables may name anon, authenticated or
public for a command other than `SELECT`, and none may on the personal tables at all. In the reader,
confirm that page views are recorded (`POST /api/analytics` answers 2xx) and the time dashboard
loads. Do not change a real course's locks to test them.

### 5. If something breaks

Do not restore anon write access or anon reads of personal tables. Instead:

- A reader `/api` route answers 503: `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` is missing or is the anon key.
- A route answers 502 or logs `permission denied`: give **service_role** what it lacks
  (`GRANT ... TO service_role`), never anon.
- A public page lost a read it needs: add a `FOR SELECT TO anon USING (true)` policy and `GRANT SELECT`
  to anon on that one public table, and say so in the next release's notes.
- Rolling back pods: go back no further than v18.0.0; its browsers need nothing the migration removed,
  and only its enrollment export stops. A release before v17.1.0 would need the public writes back, so
  it is not a rollback target.

## Presence is the first message-bus candidate

Presence and the live dashboard are the one thing still on Supabase's proprietary transport
(Realtime broadcast channels, joined with the anon key). They are also where the weakest boundary
is: anyone can broadcast a forged `lo-event`. Moving presence to the platform's own message bus,
with publishers authenticated by the data API, fixes both, and is the natural first user of that
bus and of `can()`.

## Not closed by this change

- **Realtime broadcast channels** (presence, live) are still joined with the anon key, so anyone can
  send a fake `lo-event`. Nothing is stored from them any more; `tutors-connect-latest` is written
  only by `/api/presence`.
- **`app_errors`** still accepts inserts from anyone holding the anon key, so the table can be filled
  with junk, but it can no longer be read.
- **Assignments and submissions** reach browsers only as counts, and only for educators, through
  `/api/time`.
