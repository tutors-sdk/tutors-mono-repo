# Role-Based Access Control (RBAC)

Tutors uses a lightweight RBAC system driven by `enrollment.yaml` to distinguish educators from students and to support content locking.

## Roles

There are two roles:

| Role | Description |
|------|-------------|
| `student` | Default role. No special permissions. Locked content is hidden entirely. |
| `educator` | Granted to users listed in `enrollment.yaml` `educators` array. Can lock/unlock content. |

There is no admin role. Educator status is determined solely by the enrollment file — there is no separate role assignment table or UI.

## Enrollment File

Role assignment is driven by `enrollment.yaml` at the root of a course source. This file is parsed at build time and made available as `course.enrollment`.

```yaml
educators:
  - edeleastar
  - lgriffin
whitelist:
  - student1
  - student2
students:
  - name: "John Smith"
    id: student1
  - name: "Jane Doe"
    id: student2
```

### Fields

| Field | Type | Description |
|-------|------|-------------|
| `educators` | `string[]` (optional) | GitHub usernames granted the educator role |
| `whitelist` | `string[]` | GitHub usernames permitted to access the course (when auth level >= 1) |
| `students` | `Student[]` | Named student records with `name` and `id` fields |

When a user visits a course with an enrollment file and is authenticated, the system checks their GitHub login against the `educators` array. If matched, they receive the educator role; otherwise they are a student.

### Exporting a starting list

For a Netlify-hosted course, open **Educator Control → Enrollment → Export enrollment.yaml**. This also supports courses opened through a full Netlify URL, preserving the course ID used by their activity records. The download adds unique GitHub usernames from the course's recorded calendar activity to the existing whitelist and student list. It keeps educators, manually entered names and other enrollment fields, excludes educators from new student entries, and uses stored GitHub display names where available (otherwise the username).

The server verifies the signed-in user against the published course's educators before reading student data. To start collecting a new class, publish an enrollment file listing the educators with an empty whitelist, and ask students to sign in and visit the course. Anonymous visits and activity recorded while analytics are disabled cannot supply GitHub usernames.

The exported file is a draft: visitors can include staff or former students, GitHub names are not verified class-list names, and students who have not visited are missing. Review it, add it to the course source and rebuild to apply it. The export does not update the repository or change access by itself. Custom-hosted courses are not supported by this export yet.

## Auth Levels

Auth levels are set in `properties.yaml`:

| Level | Behaviour |
|-------|-----------|
| `0` | Public — no authentication required |
| `1` | Must authenticate via GitHub. Whitelist and enrollment checks apply. |

Auth level 2 has been removed. Courses that previously used level 2 should use level 1 with an enrollment file instead.

## Permissions

Permissions are mapped to roles statically:

| Permission | Student | Educator |
|------------|---------|----------|
| `broadcast` | - | Yes |
| `quiz:manage` | - | Yes |
| `analytics:view` | - | Yes |
| `content:lock` | - | Yes |

Permissions are checked via `rbacService.hasPermission("content:lock")`.

## Content Locking

Educators can lock and unlock top-level learning objects (topics, units) to hide them from students.

### How It Works

1. When an educator visits a course, content locks are loaded from Supabase (`tutors_content_locks` table) with a localStorage fallback.
2. The educator panel (integrated into the Info sidebar) shows a **Locks** tab with toggle switches for each top-level learning object.
3. When a lock is toggled, the change is applied immediately to the reactive `contentLocks` map, persisted to localStorage, and sent to the reader's server as `PUT /api/courses/:courseid/locks`. The server checks that the signed-in user is an educator of the published course (the same check as the enrollment export), records their GitHub login as `locked_by`, and writes `tutors_content_locks` with the server-only `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` (Rules 0630-0632). The browser never writes the table.
4. Locked content is **completely hidden** from students — not blurred or greyed out.
5. A `locksLoaded` rune prevents locked content from flashing briefly before the lock state is fetched.

### Scheduled Release

**Schedule** beside a topic's switch locks it until a date and time the educator chooses (Rules 0960-0965).

- The time is **UTC** where it is typed, sent (`releaseAt` on `PUT /api/courses/:courseid/locks`) and stored (`release_at`). Educator Control shows the same moment in the computer's own time zone beside it.
- Nothing runs on a server at the release time. `rbacService` compares `release_at` with the browser's clock when it loads the locks and once a minute while a release is pending, and then drops the lock from `contentLocks`, so a page already open updates too. A computer with a wrong clock opens the topic early or late.
- Locking or unlocking by hand clears the schedule.
- Like any lock, a schedule hides content in the reader; the published course files stay public.
- It needs the `release_at` column (`20261224200000_add_content_lock_release_at.sql`). Before that migration has run, locks work as before and a schedule is reported as not saved.

### Descendant Route Filtering

Locks are stored by **topic or unit route** (e.g. `/course/cs101/topic-01`). Filtering uses **ancestor matching**: a learning object is hidden if its route includes any locked route. This matches the navigation guard in `+layout.svelte`, which blocks direct access to locked routes and their descendants.

| LO route | Locked route | Hidden from students? |
|----------|--------------|-------------------------|
| `/course/cs101/topic-01` | `/course/cs101/topic-01` | Yes (exact match) |
| `/course/cs101/topic-01/lab-03` | `/course/cs101/topic-01` | Yes (descendant) |
| `/course/cs101/topic-02/lab-03` | `/course/cs101/topic-01` | No |

This ensures child learning objects (labs, talks, notes, videos, etc.) disappear from **walls** (`/wall/lab/...`, `/wall/talk/...`, `/wall/video/...`) when their parent topic or unit is locked, not only from the course home cards.

The shared helper `isLoRouteLocked(loRoute, locks)` (exported from `@tutors/rbac`) implements this check. UI components call `rbacService.isLoLocked(lo)`, which delegates to `isLoRouteLocked` using the current `contentLocks` map. Educator bypass remains in the UI layer (`isEducator`).

### Student View

- Locked learning objects are removed from card, unit, and wall layouts entirely (including descendants of a locked topic or unit)
- Students see no indication that content has been locked
- The info sidebar shows standard course information only
- Direct navigation to a locked route or any descendant is redirected (see `+layout.svelte`)

### Educator View

- Locked learning objects remain visible with a lock icon overlay
- The info sidebar expands to a tabbed panel with: Info, Locks, Enrollment, Control, Access
- The nav bar info icon changes to the educator icon (person-with-key, red)
- The sidebar is wider (`w-2xl`) to accommodate the tabbed interface

## Whitelist Enforcement

When a course has auth level >= 1 and a whitelist, the system checks access on course visit:

1. If the user is not logged in, they are redirected to the home page
2. If the user is an educator (in the `educators` array), they bypass the whitelist check
3. If the user is not on the whitelist, they are redirected to the home page

## Architecture

### Package: `@tutors/rbac`

Located at `src/platform/rbac/`. Contains:

| File | Purpose |
|------|---------|
| `src/types.ts` | `Role`, `Permission`, and `ContentLock` type definitions |
| `src/permissions.ts` | Static role-to-permission mapping and query functions |
| `src/lock-store.ts` | Reads `tutors_content_locks` with the anon key; sends lock changes to the reader's server |
| `src/rbac-service.svelte.ts` | Main service: role resolution, lock management, educator status, `isLoRouteLocked` / `isLoLocked` |
| `src/index.ts` | Public exports (`rbacService`, `isLoRouteLocked`) |

### Reactive State (Runes)

The following runes in `@tutors/runes` support RBAC:

| Rune | Type | Purpose |
|------|------|---------|
| `isEducator` | `boolean` | Whether the current user is an educator |
| `contentLocks` | `Map<string, boolean>` | Map of learning object routes to locked status |
| `locksLoaded` | `boolean` | Whether content locks have been fetched (prevents flash) |

### Integration Points

| File | What it does |
|------|-------------|
| `connect.svelte.ts` | Calls `rbacService.loadRole()`, `checkLecturerStatus()`, and `loadContentLocks()` on course visit. Educator bypass in `checkWhiteList()`. |
| `Cards.svelte` | Hides locked cards (and descendants) from students via `rbacService.isLoLocked`. Shows lock icon on directly locked cards for educators. Waits for `locksLoaded`. |
| `Units.svelte` | Same lock filtering as Cards for unit-level content. |
| `Wall.svelte` | Filters video/podcast walls with `rbacService.isLoLocked` (these paths bypass Cards). Waits for `locksLoaded`. |
| `+layout.svelte` (reader) | Redirects students away from locked routes and descendants (`pathname.includes(route)`). |
| `InfoButton.svelte` | Renders tabbed educator panel when `showEducatorPanel` is true. Contains lock toggle switches. |
| `MainNavigator.svelte` | Passes `isEducator.value` as `showEducatorPanel` prop to InfoButton. |
| `Sidebar.svelte` | Accepts `width` prop to support wider educator sidebar. |

### Data Flow

```
enrollment.yaml (build time)
    ↓
course.enrollment.educators (runtime)
    ↓
rbacService.checkLecturerStatus() → isEducator rune
    ↓
MainNavigator passes showEducatorPanel → InfoButton
    ↓
Cards/Units/Wall call rbacService.isLoLocked + isEducator to filter visible content
```

## Supabase Setup

The `tutors_content_locks` table must exist in your Supabase project, and the reader needs the private
`PRIVATE_SUPABASE_SERVICE_ROLE_KEY` to write it: browsers only read locks, with the public anon key, and
every lock change goes through `PUT /api/courses/:courseid/locks`, which checks that the signed-in user is
an educator of the course and writes with the service_role key ([SERVER-WRITES.md](SERVER-WRITES.md)).
Never give the service_role key to a browser or a `PUBLIC_` variable.

To bootstrap a database that lacks the table, run `src/platform/rbac/sql/002_content_locks.sql`,
before or after `operate/supabase/migrations`. It creates the table, its index, Row-Level Security, one policy (a
public read) and grants: `SELECT` to anon and authenticated, everything to service_role. There is no
insert, update or delete policy, so nothing but the service_role key can write a lock. On a database that
already has the table it changes nothing; there, `20261216000000_revoke_anon_student_data.sql` removes the
write policies earlier versions of the script created (`content_locks_insert`, `content_locks_update`,
`content_locks_delete`) and the write grants, and keeps the public read.

If Supabase is unavailable, content locks fall back to localStorage.

## Icon

The educator icon is `fluent:person-key-20-filled` (a person silhouette with a key), displayed in red (`error` color). It replaces the standard info icon in the nav bar when an educator is logged in.
