# Tutors Changelog

> This repository (`tutors-mono-repo`) is the successor to
> [tutors-sdk/tutors](https://github.com/tutors-sdk/tutors).
> Version history prior to v16.0.0 originates from that repository.

> **Writing an entry.** An entry that changes something observable ends with the
> artefacts it expects to move, in a parenthesis before the PR reference:
> `Nav bar: link contrast raised to 4.5:1 on the dark theme (axe, dom) (PR #301)`.
> The vocabulary (`dom`, `screenshot`, `network`, `console`, `headers`, `axe`,
> `focus`, `metrics`, `logs`, `timing`, `persistence`, `bus`, `migration`, `upgrade`,
> `image-manifest`, `sbom`, `vulns`, `runtime`, `startup`, and the policy checks
> `image-hardening`, `build-provenance`, `vuln-ceiling`, and the informing checks
> `timing-tolerance`, `asset-graph`, `replay`, `slo`, `realtime`) and how an entry
> becomes a release claim are in [CONTRIBUTING.md](CONTRIBUTING.md#changelog-entries).
> Earlier entries carry no hints and are not rewritten.

---

## Reader (`tutors-reader`)

### Unreleased

### v18.2.0 (2027-01)

- Educator Control's Moodle sync and its Reader API route are retired. Enrollment export is unchanged, and no existing data is deleted (dom, network, persistence, logs) (PR #721)
- A course with no `properties.yaml` builds and opens; `tutors` used to fail after writing `tutors.json`, and the reader showed its 500 page (dom) (PR #798)
- The option to open an app in a forced theme is removed: no page used it. Stored themes, light and dark, reading width, icons and card colours have tests of what they do, and `@tutors/themes` goes from 46% to 64% on mutation testing (none) (PR #763)
- Course reads: the reader's server stops reading a course's `tutors.json` at 16 MiB and answers 503, and refuses a redirect to a name inside its own network. A course's title and credits are kept to 300 characters in the catalogue (Rules 1007, 1008, 1013) (network) (PR #820)

#### Fixes

- Course links: an address in a course that would run code is left out when the reader loads it, and a student's activity card always leads to the reader's own site unless it is a web resource (Rules 1011, 1012) (html, dom) (PR #826)
- A lab that is only a PDF opens and shows it, where the reader used to show its 500 page (dom) (PR #799)
- Request limits: one student can record at most 120 analytics events and 60 whiteboard saves a minute, and one course at most 60 visits a minute, in each reader process (Rules 1014, 1015, 1016) (network) (PR #828)
- Time data: a course whose whitelist does not admit the signed-in user answers 403 to a request for its time data, as its shared whiteboards do, where it used to give the class's activity under pseudonyms (Rule 1009) (network) (PR #822)
- Locked cards stay readable: the title and summary keep their full contrast (at least 4.5:1) and only the artwork and type icon fade, where the whole card used to drop to about 2:1. The "View Online" button's accessible name matches the words and count drawn on it (Rules 0952, 0953) (axe, dom, screenshot) (PR #751)
- Whiteboards: Excalidraw, React and the Supabase client are bundled from the lockfile and served by the reader, not loaded from esm.sh, so no other site can run code in a whiteboard (Rule 1022) (network, sbom) (PR #836)

### v18.1.0 (2026-12)

- Code blocks: a fenced block can number its lines, highlight the lines listed in braces, mark lines as highlighted, focused, added or removed, and show a title as its caption; copying a diff copies the code after the change. The code style menu offers every bundled style, grouped light and dark, after Match light/dark, which a student who never chose a style now gets: GitHub Light on a light page and Ayu Dark on a dark one, so a notebook's code cells are light on a light page (Rules 0824-0831) (dom, screenshot, sbom) (PR #654)
#### Database

- **Contract step: the anon access to student data is revoked by a migration.** `supabase/migrations/20261216000000_revoke_anon_student_data.sql`, written for PR #320 as `supabase/contracts/revoke_anon_student_data.sql`, removes what the anon key could still do in the database although no browser of v17.1.0 or later uses it: read or write `tutors-connect-users`, `tutors-connect-profiles`, `learning_records`, `calendar`, `assignments`, `assignments_submissions` and `whiteboard_scenes`; write `tutors-connect-latest`, `tutors-connect-courses` and `tutors_content_locks`; and call `get_count_learning_records`, `increment_calendar`, `record_page_view` and `record_heartbeat`. It drops every policy that lets anon, authenticated or PUBLIC in, whatever its name, revokes the table and function grants from all three, keeps the public reads of the catalogue, shared presence and content locks, and refuses to finish, changing nothing, if a privilege it removes is still there afterwards. It contracts for v18.0.0. **Apply it after this release's reader pods are serving**, not before the deploy like the other migrations: v18.0.0's enrollment export still read with the anon key on the server. Browser tabs opened before v17.1.0 stop saving until reloaded. Until it has run on a database, that database still allows the old access; the rehearsal and post-run checks are in guides/SERVER-WRITES.md, "Rehearsal and rollout" (migration) (#321, PR #688)

- **Contract step: only the reader's server may claim the Live budget.** `operate/supabase/migrations/20261216000100_revoke_anon_live_budget_claim.sql` revokes EXECUTE on `realtime_claim_live_publish` from anon, authenticated and PUBLIC and grants it to service_role. Every release that calls it (v17.1.0, v18.0.0) does so from the reader's server with the service_role key, so it contracts for v18.0.0 and can be applied before or after the deploy. `realtime_watch` stays callable with the anon key for Tutors Live (migration) (Rule 0892)

#### Features

- Language: Hindi (hi) joins the reader's language choices, with every message translated (i18n, dom) (PR #667)

#### Fixes

- Enrollment export: the reader's server reads course activity and student names with its service_role key instead of the public anon key, so the export keeps working once the anon access is revoked; without the key it answers 503, like the other data routes (Rule 0373) (none) (#321, PR #688)

#### Security

- Whiteboards: a personal whiteboard is saved only for a published course that admits the student, as a shared one is, and a student holds at most 50 personal whiteboards. A new one past that is answered 409 and not saved; boards already held keep saving (Rules 0917, 0918) (network, persistence) (PR #711)
- Tutors Live: the reader's server accepts at most 60 learning events a minute from one signed-in student and answers 429 with `Retry-After` beyond that, publishing none of the excess. The count is kept per reader process (Rule 0899) (network) (PR #706)
- Whiteboard editor: the pinned Excalidraw stylesheet it loads from esm.sh is checked with subresource integrity (sha384, `crossorigin="anonymous"`) (network) (PR #727)

- Tutors Live: `POST /api/live/activity` accepts a learning event only from a signed-in session (401 otherwise) and publishes it under the session's login, name and avatar, whatever the body names (Rules 0890, 0891) (network, realtime)

- Content locks: `packages/svelte/utils/rbac/sql/002_content_locks.sql`, the bootstrap for a database without `tutors_content_locks`, no longer creates the insert, update and delete policies that let anyone holding the anon key write any lock. A new table gets a public read and nothing else, and only the reader's server writes it with the service_role key; a database that already has the table is left unchanged by the script (none) (#321, PR #688)

### v18.0.0 (2026-12)

#### Database

- **Five Supabase migrations must be applied before the deploy**, in name order. All five are expand only, so they were applied to tutors-prod on 3 November 2026, ahead of the release, while v17.0.0 was still serving: `20261015_calendar_course_day_index.sql` (an index on `calendar (courseid, id)` for Tutors Time's date-range read), `20261016_realtime_live_budget.sql` (the `realtime_settings`, `realtime_budget` and `realtime_watchers` tables and the `realtime_watch`, `realtime_claim_live_publish` and `live_budget_tier` functions), `20261017000000_create_whiteboard_scenes.sql`, `20261017000100_restrict_app_errors_reads.sql` and `20261017000200_create_get_student_count.sql`. The last three needed `20260822_create_app_errors.sql`, which had never reached tutors-prod, applied first. Without `realtime_claim_live_publish` the reader's server publishes no learning event at all and Tutors Live's feed is silent; the other four degrade rather than fail (migration, persistence) (PRs #320, #480, #481)

#### Features

- Enrollment: **Educator Control → Enrollment → Export enrollment.yaml** downloads a draft enrollment file assembled from the course's recorded visitors, so a lecturer no longer collects GitHub usernames by hand. It keeps the existing educators, whitelist, names and any additional enrollment fields, leaves educators out of the new student entries, deduplicates visitors and reads every activity page, and falls back to the username when someone has no display name. The server checks the caller is an educator of the published course before reading any student data, and returns a private, uncacheable attachment or nothing at all (PR #514) (dom, network, headers)
- Quizzes: a question or an option can carry a fenced code block, highlighted the way a lab step's is. Open the quiz with four backticks or `~~~quiz` to nest a three-backtick snippet; a `---` or `field:` line inside a snippet stays part of the code (PR #548) (dom)
- Deployment: an app says which environment variable or service key it lacks, and `/healthz` answers 503 until the deployment is complete, instead of starting cleanly and failing one route at a time. Between v17.0.0 and v17.1.0 the reader gained `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`, `PRIVATE_API_ALLOWED_ORIGINS`, `PRIVATE_TUTORS_ADMINS` and `PRIVATE_COURSE_HOSTS`, and the Moodle variables moved from Tutors Time to the reader, but every one was declared optional. A deployment missing the service-role key therefore started, answered 200 on `/healthz`, and answered 503 from every authenticated `/api` route; the tests and the harness supply their own values, so neither could see the gap (Rules 0683-0691) (logs, network) (PR #571)
- Tutors Validator: a separate app that finds a course's problems before students meet them. It takes a published course URL, a Netlify name, a reader link or a direct `tutors.json`, and checks the whole learning-object schema, the metadata — every student, educator and whitelist entry — and nested quizzes. A source ZIP can be dropped in instead, and every shared source rule runs in a browser worker: folders, required files, YAML, local images, links, quizzes, Marp and Mermaid. It uses the shared Tutors shell, appearance settings, navigation and footer. The malformed enrollment records behind the lock failure in #590 are the kind of thing it is for (Rules 0620, 0754-0757) (dom, axe, network, headers, sbom) (PR #593)
- A high-contrast theme, selectable with the others (Rules 0037, 0537, 0801) (dom, screenshot, axe) (PR #642)
- Accessibility: `@tutors/a11y` gains `trapFocus(container)`, which keeps Tab and Shift+Tab inside an open dialog and re-reads the focusable elements on each key press so content added or disabled while it is open is respected, and `announce(message)` for screen-reader live regions. The package exported only `prefersReducedMotion` before. Nothing in the apps calls them yet, so a student sees no difference in this release (none) (PR #637)

#### Fixes

- Database: `whiteboard_scenes` is created by a migration (`20261017000000_create_whiteboard_scenes.sql`) instead of a hand-run script that never reached tutors-prod; it has Row-Level Security and no anon policy (migration) (PR #320)
- Database: app_errors is no longer readable with the anon key; the table has never existed on tutors-prod, so no deployed version reads it. `get_error_counts` now runs as its owner and returns only per-app counts, so `/healthz` keeps its error counts (migration) (PR #320)
- Database: `get_student_count()` returns the number of student profiles without exposing them, ahead of removing anon reads of `tutors-connect-profiles` (PR #320)
- Database: the contract step that revokes anonymous access to personal student rows, assignment rows, content-lock writes and student-counter RPCs is written (`supabase/contracts/revoke_anon_student_data.sql`) but ships in the next release, once no pod of this one's predecessors is left. `pnpm check:migrations` now refuses a contract step in the same release as its expand (`-- contract-for:` header) (PR #320)
- Course reader: a tab keeps one activity heartbeat however often the course pages open, and leaving the course pages stops it. Each entry to the course pages used to start another 30-second heartbeat that leaving never stopped, so activity time was over-counted and every extra heartbeat made its own database write (Rules 0649, 0650) (network, persistence) (PR #530)
- Course addresses are normalized once: a bare id, a Netlify host name and a full `https://` URL all fetch the same `tutors.json` exactly once and share one cache entry. A full URL used to be requested as `https://https://…` and fail. Each course is also fetched and linked over the protocol of its own address, so opening a localhost course no longer leaves later hosted courses loading over http (#528, Rules 0659, 0660) (network, dom) (PR #533)
- Content locks: a lock change the server does not save is rolled back on the educator's screen and reported as not saved, instead of being shown as in force while students still see the previous setting. A reader with no lock database keeps the change in that browser and says so; a change still waiting for the server cannot be toggled again; and an answer that arrives after the educator has moved to another course no longer alters the course now on screen (#527, Rules 0630, 0631, 0632, 0657, 0658) (dom, persistence) (PR #535)
- Calendar button: the name a screen reader speaks now begins with the week written on the button and ends with what the button does, instead of replacing the visible words with "View Calendar for this course". Someone driving the page by voice could not name the button by what they could read on it (WCAG 2.5.3, Rule 0051) (dom) (PR #545)
- Talks: switching a talk's PDF reader to the browser reader and back shows the Adobe viewer that was already rendered. It is hidden while the browser reader is in use rather than torn down, so Adobe is never asked to render the same talk twice and the student keeps their page and zoom. The second render left a blank viewer before v17.0.0 and a 500 inside the viewer after it; the v17.0.0 note that recorded this as fixed (PR #446) was wrong (#374, Rule 0285) (dom) (PR #567)
- Talks: leaving a talk that was open in the browser reader releases the PDF and reports nothing. The reader asked the loaded document to destroy itself, but pdfjs hangs `destroy()` on the loading task rather than the document, so every departure threw `destroy is not a function` into the error log and left the PDF worker running. The thrown error also stopped Adobe's viewer returning when a student switched back, so this had to be fixed before the switch could work at all (Rule 0682) (dom) (PR #567)
- Header buttons: Preferences is announced as "Preferences" rather than "Open Theme Menu", and the `Ctrl K` / `⌘K` hint on Search and the `esc` hint on the search dialog's Close are drawn in CSS instead of being part of the button's text, with the keys announced through `aria-keyshortcuts`. All three controls showed one thing and were announced as another, which axe 4.14 reports as a Label in Name failure (WCAG 2.5.3) and which left anyone driving the page by voice unable to name them (PR #505) (dom, axe)
- Docs for LLMs: the download links use the protocol the reader read the course with, so a course served over http from `localhost` or a `192.*` address links to its own files instead of to an `https://localhost:8081/...` address that never loads. Published courses are unchanged (Rule 0600) (dom) (PR #506)
- Content locks: an educator whose GitHub login is listed in `educators` can lock and unlock content even when the enrollment's student list is incomplete. The shared educator check validated the whole enrollment first, so a null `whitelist` or `students`, or a student entry missing `name` or `id`, answered 502 before the lock was written and the educator was told "Lock change not saved". Only `educators` is validated when establishing permission; the full student-list validation moves to the enrollment export route, which needs those fields and still refuses a partial export (network, persistence) (PR #590)
- Code highlighting loads only for a course that has code. Shiki's 30 grammars and 7 themes — 2.8 MB, 363 kB gzipped — were imported statically by the markdown service that the root layout reaches, so every page including the home page downloaded them. They now load on demand, as KaTeX already did (Rule 0795) (PR #626)
- The Irish lecturer panel and menu strings are translated (Rule 0798) (dom) (PR #635)
- Recently accessed: a private course that turns a signed-in student away is no longer recorded as a visit, so its name and card stop appearing under Recently accessed for someone it will not let in. The layout sent them away but the visit was written anyway. A whitelisted student or an educator is recorded as before (Rule 0605) (persistence) (PR #510)

#### Security

- Content locks are written by the reader's server, which checks the signed-in user is an educator of the published course and records the lock under their own login, through a new `PUT /api/courses/:courseid/locks` using the private service_role key. Educator Control used to write `tutors_content_locks` straight to Supabase with the anon key that ships in every page, and that table's policies allowed any insert, update or delete, so anyone holding the key could lock or unlock any course's content under any name. A refused change puts the switch back; with no database the browser keeps its local copy as before, and `removeLock` — an unused anon delete — is gone (Rules 0630-0632) (persistence, sbom, logs) (PR #518)
- The Moodle sync is an educator-only action in the reader (**Educator Control → Enrollment → Moodle sync**) behind a new `POST /api/courses/:courseid/moodle-sync` that checks the educator, validates the ids and writes with the service_role key. Tutors Time's `POST /api/sync` had no authentication at all: anyone who could reach the app could make its server call Moodle with the institution's web-service token for any course id and write rows with the anon key. Tutors Time still shows assignments; it no longer runs the sync (Rules 0633, 0634) (persistence, sbom, logs) (PR #519)

- Browser packages reach personal data only through the new `@tutors/data-api` package; CI refuses a database-client import in browser code and any browser write outside the data API (PR #327)

- Background data responses do not refresh session cookies, so a delayed response cannot undo logout or restore the previous account after a switch (network) (PR #320)
- Student data goes through the reader's server: learning records, calendar time, sentiment, online status, presence, course-visit history and the course catalogue are saved by new `/api` routes that check the verified Better Auth identity and use a private service_role key, and each row is stored under the session's login whatever the request names (Rules 0071, 0072) (network, persistence) (PR #320)
- Content locks: only an educator of the course (its `enrollment.yaml`, or `PRIVATE_TUTORS_ADMINS`) can lock or unlock it; the server checks, and answers 403 to anyone else (Rule 0065) (network) (PR #320)
- My time: a student sees their own time and their classmates under pseudonyms, with no classmate's name or avatar (Rule 0066). The pseudonyms are random and new on every answer, so they cannot be linked from one request to the next (Rule 0075) (network) (PR #320)
- Content locks and time data: when a course's host cannot be read, the reader decides from the educators it read within the last hour (Rule 0074), and without such a copy answers 503 instead of treating an educator as a student (Rule 0073) (network) (PR #320)
- Whiteboards: edits are saved through the server, for signed-in students only, in a personal room only its owner can read or overwrite; personal rooms have their own namespace, so no shared room id can name one, and no longer use public Realtime channels; an anonymous visitor is told to sign in to save (Rule 0068) (network, dom on `reader:whiteboard`) (PR #320, PR #328)
- Marp talks: a slide's HTML is sanitized before it is shown, so a course author's markdown can no longer run script in the reader's origin. Event handler attributes, scripts, `javascript:` URLs (in links, images and SVG), `object`, `embed`, `meta` refresh and iframe `srcdoc` are removed; headings, images, links, highlighted code, math, Mermaid diagrams and split backgrounds are unchanged. Sanitization was dropped from Marp rendering in v16.0.2 because DOMPurify empties a slide by discarding everything inside its SVG `foreignObject`; each `<section>` is now sanitized on its own and Marp's SVG stage rebuilt around it (#521, Rules 0645, 0646) (dom) (PR #537)

  Deploy with `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` (a Secret, never a `PUBLIC_` variable) and `PRIVATE_API_ALLOWED_ORIGINS`; see guides/SERVER-WRITES.md. Apply the anon-access revocation after the new pods are serving traffic.

#### Chores

- Whiteboards: every room has a Realtime budget. The cursor interval follows the number of people in the room (100ms up to 3, 250ms up to 6, 500ms up to 8), cursors stop being broadcast above 8, a pointer that has moved less than 4 pixels sends nothing, and scene changes are batched to at most one send every 250ms (Rules 0275, 0276, 0281, 0307-0310) (PR #476)
- Every Realtime channel is opened through one budgeted port, shaped like the identity port, instead of services calling `supabase.channel()` for themselves. Nothing capped what a tab sent, nothing counted messages, and realtime-js rejoined on a fixed schedule so every tab came back at the same moment after a Supabase blip (PR #478)
- The gaps #488 raised that main could close without new work are closed (PR #489)
- The reader can be built as static files that any plain file server can host: `SVELTEKIT_ADAPTER=static` selects `@sveltejs/adapter-static` with a `200.html` fallback and writes to `build/`, the root layout load moves off the server, and the default `node` build is unchanged. Tutors Studio is moving to one installer that carries the production reader and serves it from 127.0.0.1 (Rules 0620, 0770-0773) (sbom) (PR #605)
- `@sveltejs/kit` 3.1.1 and `adapter-node` 6.0.1, which clears all six advisories the dependency audit reported on `main` — five SvelteKit (remote-function form DoS, a server-only import guard that could inline secrets into the client bundle, private `query.batch` collisions, an adapter-node `URIError` on a rerouted malformed pathname, and a protocol-relative import during server-side route resolution) and one adapter-node crash when proxying certain `fetch` requests. None was reachable in Tutors as it stands (sbom) (PR #619)
- The five apps and the seven packages with a TypeScript config share one `tsconfig.base.json` instead of copy-pasted files that disagreed on `target`, `lib` and which flags they set (PR #639)
- The reader build is quieter: `ui-navigators` declares `@sveltejs/kit` as a peer and dev dependency and adds a `svelte` export condition, so svelte-package stops warning, and `ui-components` drops a `vite build` of `src/styles.css` that wrote a `dist/style.css` nothing reads and was where lightningcss warned four times on `@source` (PR #624)

### v17.0.0 (2026-10)

#### Breaking Changes

- **The GitHub OAuth callback URL has moved.** Sign-in runs on Better Auth instead of Auth.js, and its routes are mounted at `/api/auth` rather than `/auth`: the callback is now `https://<host>/api/auth/callback/github`. There is no redirect from the old path, so **add the new callback URL to each deployment's GitHub OAuth app before upgrading** or sign-in fails. The environment variable names are unchanged (`PRIVATE_AUTH_SECRET`, `PRIVATE_AUTH_GITHUB_ID`, `PRIVATE_AUTH_GITHUB_SECRET`) (dom, network) (PRs #417, #438, #461, #463)
- **The upgrade signs everyone out.** Better Auth cannot read an Auth.js session cookie, so every student signs in once more after the deploy. Sessions remain cookie-held with no new database table; they last 30 days and renew on a visit (Rules 0250-0259) (PRs #417, #461, #463)
- **Per-app `.env` files are no longer read.** All four apps resolve their environment from the single `.env` at the repository root. Move any per-app values into it and delete the old files; `.env.example` lists every key (PRs #276, #392)

#### Features

- **Tutors is rebuilt on the Paper design system.** Every page is redrawn: a resource card carries its title and type icon above its artwork and its summary below, tinted and bordered in its type's colour, and every card in a grid takes the height of the tallest; the course tree aligns its counts and chevrons in one column whether open or closed; theme, appearance and language move into a Preferences menu drawn above the page; search becomes a dialog opened from the header or with Ctrl+K that ranks title matches ahead of summary and body matches, accepts several words in any order, and scrolls to and highlights the match on the page it opens; a lab's step list marks only the current step however the student got there; a note collapses its table of contents under "On this page" and gives every code block a "Copy code" button; the content width and theme a student chooses survive a reload. Pages lay out without horizontal scrolling from 320 to 1440 pixels and carry no critical or serious WCAG 2.1 AA violations in either appearance (Rules 0019-0058) (dom, screenshot, axe) (PR #313)
- Phones and tablets fit: two cards to a row from 390 pixels and one below that, a header that slides out of view as the student scrolls down and back as they scroll up, lab and note tables that scroll sideways within their panel rather than breaking words, and no keyboard shortcut hints on a device with no pointer (Rules 0031, 0059-0062) (dom, screenshot) (PRs #318, #330)
- The side menu leads with the learning object that is open — its title and artwork, then a link to its parent — with the full title, artwork and summary card on request for labs and notebooks and immediately for everything else, in place of a heading on the canvas. A course that names credits in its properties shows them beside its title on screens 1024 pixels and wider (Rules 0260, 0261) (dom) (PR #400)
- A notebook's markdown headings appear in the course navigation beside a lab's steps, and the cell being read is marked whether the student scrolls, uses the outline or pages through the cells (Rules 0232, 0233) (dom) (PR #386)
- Runnable notebook exercises: a cell its author tagged as an exercise is editable and runs in the student's browser, a cell tagged as a solution appears only once the student asks for it, and every other code cell shows its saved output alone (Rules 0237, 0238) (dom) (PR #387)
- The guided tour walks the whole shell — across the header left to right, down the side menu top to bottom, then through each kind of card on the page — waits at the menu step until the mobile drawer is open, and restores the drawer's original state if the tour is cancelled (Rules 0242-0249) (dom) (PR #396)
- Educator Control moved into the side menu's Learn section, as its last option, for an educator of the course (Rules 0024, 0053, 0217) (dom) (PR #373)
- Course tools badge the "View Online" row with how many classmates are online; the account avatar is no longer badged (Rules 0046, 0239) (dom) (PR #389)
- The side menu's course sections are ordered Learn, then Activity, then Companions (Rule 0240) (dom) (PR #390)
- The reader runs on SvelteKit 3 (asset-graph) (PR #466)

#### Fixes

- Hidden content is left out of everything a course offers to LLMs: a hidden learning object and its descendants get no entry on the LLM docs page and no text or PDF download of their own (Rules 0300, 0301) (dom, network) (PR #473)
- Readers no longer join a course Realtime channel. The online list is read from stored activity, lists the classmates active in the last five minutes, refreshes every 60 seconds while the tab is visible, and keeps the last list rather than emptying it when a read fails (Rules 0302, 0306, 0317, 0318) (network, bus) (PR #474)
- A page view, and each 30 seconds of activity on a visible course page, is recorded in one database request instead of several read-then-write requests. A database without the new functions falls back to the per-table requests (Rules 0303-0305) (persistence, network, migration) (PR #475)
- Supabase Realtime volume cut across the board: an activity channel is reused for the same scope and dropped when its view is left, whiteboard cursor updates coalesce into at most one broadcast every 50 milliseconds, a whiteboard with no other participant saves without broadcasting, and a course activity message carrying no student identity is ignored (Rules 0273-0282) (network, bus) (PR #429)
- The reader no longer subscribes to the platform-wide `tutors-all-course-access` channel it never read. It still publishes to it, so Tutors Live is fed as before at one message per event per watching dashboard. Shipped ahead of this release as the 16.2.3 hotfix (Rules 0271, 0272) (network, bus) (PR #414)
- A learning event is reported once the navigation lands, for the learning object the student arrives at (Rule 0283) (network) (PR #428)
- Switching a talk's PDF reader back to Adobe shows the Adobe viewer again (Rule 0285) (dom) (PR #446)
- The course calendar is offered only when the course's `calendar.yaml` lists at least one week (Rule 0284) (dom) (PR #445)
- Topic pages carry a level-1 heading naming the topic, visually hidden because the side menu's card already shows the title (Rule 0262) (dom, axe) (PR #420)
- The site footer sits at the bottom of the viewport when the content fits and after the content when it does not (Rule 0241) (screenshot) (PR #397)
- The sign-in page has a title, and the Paper rebuild's accessibility fixes are recorded: sign-in button contrast, a navigation dialog trigger that no longer wraps a control, and named code-block copy buttons (Rules 0051, 0216) (axe) (PR #364)
- Every landmark and header control in the course shell has an accessible name no sibling shares, the site footer is a named `contentinfo` outside `main`, and a search result list is named "Search results" (Rules 0170-0173) (axe, dom) (PR #338)
- A course that does not exist shows Page Not Found with a link home instead of "500 Server Error", and an unreachable host is distinguished from a 404 (Rule 0028) (dom) (PRs #274, #293)
- The whiteboard loads its scene, follows dark mode and matches the Paper UI (dom, screenshot) (PR #316)
- Error reports flushed on page unload reach `app_errors` (console, network) (PR #353)
- A first visit counts as one when the increments rpc returns no rows (persistence) (PR #286)
- A Supabase error's message reaches the log instead of being swallowed (logs) (PR #273)
- Variable data is kept out of log messages, and a test guards it (logs) (PR #297)
- The course calendar is read through the clock seam, and the commit is kept off `/_app/version.json` (timing) (PR #296)
- Netlify cold starts restored for all four apps: `@opentelemetry/api` is resolved at runtime rather than left to the function bundle (timing, startup) (PR #468)
- Netlify builds are named after their commit (network) (PR #354)
- Dependency advisories and reader warnings remediated, with `devalue` held at 5.9.1 or later for GHSA-9rgm-9g3h-6x36 (sbom, vulns) (PRs #391, #352)

#### Chores

- The connect, course home and course tools menus rationalised: an educator of a course is offered its class activity link in course tools, and the sentiment picker lives in the account menu alone (Rules 0025, 0026, 0046, 0063, 0064) (dom) (commit 8582ef2, not from a pull request)
- Sign-in and session behaviour pinned by Rules before the move off Auth.js (Rules 0250-0259) (PR #417)
- Quizzes documented as a formative self-check rather than assessment (PR #302)
- Shared Vite and Svelte config helpers, and shared app configuration moved into Vite (PRs #266, #464)
- Backward-compatibility type aliases dropped from `connect` (PR #393)
- The reader README rewritten (PR #395)

### v16.2.2 (2026-09)

#### Fixes

- Card summaries: markdown in the summary line of a lab, note, notebook or quiz now renders on the card. Summary conversion was deferred along with the body for these types, so a summary written as `**bold** intro` showed its own source until the learning object was opened (PR #263)
- Translations: accents and umlauts restored across the German, Spanish, French and Italian messages — `oeffnen` is again `öffnen` (PR #259)

### v16.2.1 (2026-09)

#### Features

- Quiz learning objects (PR #260): a `quiz-*` folder containing a markdown file with a fenced `quiz` block renders as an interactive quiz — one question at a time, free navigation between questions, submission gated on a complete answer set, and a scored results page with a retake. Multiple-choice and true/false are supported, and question and option text is rendered as markdown
- Quiz options form a WAI-ARIA radio group with roving tabindex and arrow-key navigation
- A quiz wall at `/wall/quiz/{courseid}`, listing every quiz in a course

  Answers are held in memory only and are not recorded; `time_limit` is accepted
  by the parser but not yet enforced. This is a self-check for students rather
  than an assessment.

  Courses must be regenerated with `@tutors/tutors-gen-lib` 5.3.0 or later.
  Earlier generators do not know the `quiz` type and mistype a `quiz-*` folder
  as its enclosing topic, which renders as an empty topic page.

### v16.2.0 (2026-09)

#### Features

- Liveness probe at `/healthz/live` and a Prometheus metrics endpoint at `/metrics` — see Infrastructure below

#### Fixes

- Calendar: assessment due dates are reformatted for display and emphasised in the week row; unparseable dates fall back to the raw value (PR #231)

### v16.1.8 (2026-09)

#### Features

- Create wizard: optional `.gitignore` and README in generated courses (PR #197)
- Create wizard: the downloaded zip now includes a `course.json` manifest describing the generated course (PR #153)
- Create wizard: import an existing `course.json` to pre-fill the wizard fields (PR #154)

#### Fixes

- Logging: the analytics beacon now flushes reliably, UI errors are reported through the logger rather than silently swallowed, and stray console output was removed from Marp talks and the whiteboard viewer (PR #173)
- Tutors Live menu link now points at the Live deployment instead of a reader-relative path that 404s (PR #225)

#### Chores

- API surface report regenerated for `getPanoptoUrls` (PR #193)
- Dependency update: eslint 10.10.0 (PR #189)
- README: Node prerequisite corrected to >= 22.12.0, matching the `engines.node` raised in v16.1.6

### v16.1.6 (2026-09)

#### Fixes

- Content locking: enrolled students no longer hit a navigation loop ("Attempt to use history.pushState() more than 100 times per 10 seconds") when landing on a locked route — the redirect target is excluded from the lock check and the redirect replaces history rather than pushing to it (PR #205)
- Content locking: the course context tree (TOC sidebar) now renders for enrolled students, rebuilding when lock state resolves instead of being computed once at mount (PR #205)
- Content locking: educator/student role is re-resolved after sign-in on enrolment courses, so lock state matches the signed-in user without a page reload (PR #205)
- Content locking: locks are now loaded in anonymous-mode builds; previously an enrolment course rendered with no cards, wall entries or context tree because lock state never resolved
- Content locking: a failing lock store no longer surfaces as an unhandled promise rejection on every course visit

#### Chores

- Dependency updates: mermaid 12, markdown-it-anchor 10, vite 8.3, zod 4.6, @supabase/supabase-js 2.116, isomorphic-dompurify 4.2, @playwright/test 1.63, typescript-eslint 8.70, and the GitHub Actions group (PRs #215–#223)
- `engines.node` raised to >=22.12.0, required by mermaid 12 and already matching CI and the Netlify builds

### v16.1.5 (2026-09)

#### Features

- Panopto video support: embed Panopto-hosted videos in courses via `panopto=` video identifiers (PR #188)

#### Fixes

- Course visit card thumbnail missing on home page recently accessed / favourites cards for courses without a custom icon (PR #191)
- Content locking: course context sidebar tree collapsed by default; TOC tree refactored with RBAC-aware visibility filtering; LLM export links respect content locks for enrolled students (PR #204)
- Circular card title no longer hidden behind the card image (PR #194)
- Student card name no longer collides with the type label; type label truncates on narrow cards (PR #201)
- PDF.js worker updated

### v16.1.4 (2026-09)

#### Fixes

- Exclude locked content from walls: labs/talks/videos under a locked topic are now hidden from students on wall pages, with correct ancestor matching for topics nested inside units (PR #183)

### v16.1.3 (2026-09)

#### Features

- Create wizard: new **Include calendar** and **Include enrollment** options, seeding `calendar.yaml` (12-week worked example with a reading-week break and assignments at weeks 6 and 12) and a fully-commented `enrollment.yaml`; enriched `properties.yaml` with commented, documented examples for every supported property (PR #147)
- Home footer: replaced the Catalogue link with an "Explore What's New in Tutors" link

#### Fixes

- Custom companion icons defined in `properties.yaml` are now registered in the theme icon library so they render correctly (previously all other custom-companion aspects worked except the icon) (PR #147)

### v16.1.2 (2026-08)

#### Fixes

- Units containing only panel talks (or other panel LOs) now display correctly — `hasVisibleLos` previously ignored panel content excluded from `standardLos` (PR #107)

### v16.1.1 (2026-08)

#### Features

- New calendar format with week numbers, assessments, and year field (backward compatible with legacy format)
- Whiteboard property flag (`whiteboard: 1`) to control course whiteboard visibility
- RBAC system: educator role via `educators` array in `enrollment.yaml`
- Educator panel with tabbed sidebar (Info, Locks, Enrollment, Access)
- Content locking: educators can lock/unlock individual topics to control student visibility

#### Fixes

- Educator role no longer persists when navigating to a course without enrollment
- Content locks now target individual topics within units (previously locked at unit level, causing all units to share a single lock state)
- Unit containers hidden when all their topics are locked (no empty unit shells for students)
- Supabase Realtime broadcast callback types aligned with API

### v16.1.0 (2026-08)

- Version bump (superseded by 16.1.1)

### v16.0.4 (2026-08)

- Whiteboard learning object type with Excalidraw viewer support
- Version bump aligned with JSR packages 5.1.0 release

### v16.0.2 (2026-08)

#### Fixes

- Remove CSP config that blocked Adobe Acrobat PDF viewer SDK and other external scripts
- Remove DOMPurify sanitization from Marp slide rendering — Marp HTML is from trusted course markdown, and DOMPurify strips SVG/foreignObject elements required for rendering
- Revert hooks.server.ts to v16.0.0 version — remove Zod env validation that throws on missing env vars

### v16.0.1 (2026-08)

#### Security

- Replace unmaintained `@iktakahiro/markdown-it-katex` with `@mdit/plugin-katex` v1.0.2, resolving 3 CVEs (PR #28)
- Override vulnerable `cookie` dependency to `>=0.7.0 <1.0.0` (PR #27)

#### Features

- OKF v0.2 knowledge bundle generator for LLM codebase analysis (PR #24)

#### Fixes

- KaTeX CDN CSS updated from 0.16.8 to 0.18.1

### v16.0.0 (2026-08)

- Initial monorepo release

---

## Live (`tutors-live`)

### Unreleased

### v18.0.0 (2026-12)

- Learning events are published by the reader's server within a daily Realtime budget instead of being broadcast from the browser. The reader posts each event to `POST /api/live/activity`; the server asks the database which feeds to publish to, charges the day's budget, and reports itself as a watcher of a feed it is showing every 60 seconds (Rules 0317, 0330, 0331, 0334) (network, persistence) (PR #481)

### v17.0.0 (2026-10)

#### Breaking Changes

- **Per-app `.env` files are no longer read** — see Reader above (PRs #276, #392)

#### Features

- Live is brought onto the Paper design system and the reader's UX patterns: the same cards, header, navigation and Preferences menu (dom, screenshot, axe) (PRs #313, #331)
- Live runs on SvelteKit 3 (asset-graph) (PR #466)

#### Fixes

- Live's landing page is now the only subscriber to the platform-wide `tutors-all-course-access` channel; readers publish to it without joining it, so Live is fed at one message per event per watching dashboard instead of one per reader online (network, bus) (PRs #414, #429, #474)
- Netlify cold starts restored, and builds named after their commit (timing, startup, network) (PRs #468, #354)

### v16.2.0 (2026-09)

#### Features

- Liveness probe at `/healthz/live` and a Prometheus metrics endpoint at `/metrics` — see Infrastructure below

### v16.1.8 (2026-09)

#### Fixes

- Course group header: the course title link pointed at `/course/{courseId}`, which 404s on the Live deployment — it now targets the reader origin, and the live stream link is relative to Live itself (PRs #225, #226)
- Online course and student cards linked to reader-relative paths broadcast over presence, so every card 404d on the Live origin; they now resolve against the reader (PR #226)

### v16.1.5 (2026-09)

#### Fixes

- Student card name no longer collides with the type label; type label truncates on narrow cards (PR #201)

### v16.0.2 (2026-08)

#### Fixes

- Disable SSR — browser-only APIs (PartyKit/WebSocket) caused 500 errors on Netlify serverless functions
- Remove hooks.server.ts and hooks.client.ts — added by PRs but not present in v16.0.0, caused deployment failures

### v16.0.0 (2026-08)

- Initial monorepo release

---

## Catalogue (`tutors-catalogue`)

### Unreleased

### v18.0.0 (2026-12)

- The student count comes from `get_student_count()`, which returns the number without reading any student's profile (Rule 0070) (network) (PR #320)
- The catalogue no longer deletes courses from the browser; the unused `pruneCatalogue` and `deleteCourses` are removed (PR #320)
- Without Supabase configured, the catalogue shows an empty list and a student count of 0 instead of logging two errors. The package already promised to degrade rather than throw, but the catalogue read the client unguarded, so the home page threw a `TypeError` that was caught and written to the error log and to `app_errors`. This affected local development, anon mode and the release harness; production has Supabase configured (Rule 0370) (console) (PR #487)
### v17.0.0 (2026-10)

#### Breaking Changes

- **Per-app `.env` files are no longer read** — see Reader above (PRs #276, #392)

#### Features

- The catalogue is brought onto the Paper design system and the reader's UX patterns (dom, screenshot, axe) (PRs #313, #331)
- The catalogue runs on SvelteKit 3 (asset-graph) (PR #466)

#### Fixes

- Every link in the catalogue header has an accessible name no other header link shares (Rule 0173) (axe) (PR #338)
- Netlify cold starts restored, and builds named after their commit (timing, startup, network) (PRs #468, #354)

### v16.2.0 (2026-09)

#### Features

- Liveness probe at `/healthz/live` and a Prometheus metrics endpoint at `/metrics` — see Infrastructure below

### v16.0.2 (2026-08)

#### Fixes

- Remove hooks.server.ts and hooks.client.ts — caused deployment failures

### v16.0.0 (2026-08)

- Initial monorepo release

---

## Time (`tutors-time`)

### Unreleased

### v18.2.0 (2027-01)

- Time's Assignments report is retired. Existing bookmarks open the course medians, and the Reader no longer queries the assignment or submission tables (dom, network, persistence) (PR #721)

### v18.0.0 (2026-12)

- Course time data is read from the reader's `GET /api/time/<course>` with the viewer's reader session instead of from the database with the anon key; an educator of the course sees every student, anyone else signed in sees their own time, and a viewer not signed in to the reader is shown a link to sign in (Rule 0067). The reader logs each read with the course and the viewer's role (network, dom, screenshot, logs) (PR #320)

  Deploy Time with `PUBLIC_READER_URL` set to the reader people sign in at; the reader holds `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`.
- The reporting period an instructor picks is part of the address (`?start=YYYY-MM-DD&end=YYYY-MM-DD`, both inclusive, either optional), so every total covers those days and no others. Sidebar links, student drill-downs, the breadcrumb, the raw tables and the `/<course>`, `/calendar` and `/lab` redirects all keep it, and so do reload and back/forward. The header names the period. A date that is not a calendar date, or a start after the end, is a 400 page saying so rather than a silently wider report. (#526, Rules 0655, 0656) (dom, network) (PR #534)
- A chosen date range goes into the database query (`id >= start`, `id <= end`) with a new `(courseid, id)` index behind it, so only those days leave the database. The whole calendar used to be fetched and the days outside the range dropped in the browser; the calendar was one of the original Supabase load culprits. With no range the report reads the whole course as before (Rule 0319) (network) (PR #480)
- Labs are keyed by their path within the course rather than by the `book…` segment alone, so two topics that each hold a `book-lab-01` get a column and a median each instead of being added together — a student with 25 minutes in Topic 1's lab and 5 in Topic 2's showed as 30 minutes in one lab. Column labels stay short where a lab id is unique and gain their topic (`topic-01/book-lab-01`) only where two labs share one; the full path is in the header tooltip. Found by the release harness (Rule 0602) (dom) (PR #511)
- A course's PIN is read from the host that actually serves the course, resolved the way the reader resolves a course id, instead of always from `https://<course id>.netlify.app/tutors.json`. A course on its own domain or on a local machine fetched the wrong host, got no PIN, and could never be opened past the PIN prompt. A bare id is still a Netlify site, so existing courses are unaffected. Found by the release harness (Rule 0603) (network) (PR #508)
- One database client is reused per url and key instead of a new one per read. Each read built another auth client on the same storage key, so supabase-js logged "Multiple GoTrueClient instances detected" and concurrent reads contended for the auth lock; about one fresh-browser load in eight, the shell rendered but the course's time never finished loading with no request open. Found by the release harness (Rule 0601) (console, network) (PR #507)
- Heat maps are laid out only after the page has been laid out and its web fonts have loaded, so the day grid is the same on every load of the same build and data. Heat.js measures text and cell widths once while it draws, and Inter loads with `display=swap`, so the grid was previously laid out on whichever font happened to be active at that moment. Found by the release harness (Rule 0604) (screenshot) (PR #509)
- The Moodle sync has moved to the reader, where it is educator-only; Tutors Time still shows assignments but no longer runs the sync, and its unauthenticated `POST /api/sync`, the Moodle fields in the open-course dialog and the `classTime.moodle*` messages are gone. `MOODLE_WS_URL`, `MOODLE_WS_REST_FORMAT`, `SYNC_INTERVAL_MINUTES` and `MOODLE_WS_TOKEN` move from the time overlay and secret to the reader's (Rules 0633, 0634) (PR #519)

### v17.0.0 (2026-10)

#### Breaking Changes

- **Per-app `.env` files are no longer read** — see Reader above (PRs #276, #392)

#### Features

- Time is brought onto the Paper design system and the reader's UX patterns (dom, screenshot, axe) (PRs #313, #331)
- Time runs on SvelteKit 3 (asset-graph) (PR #466)

#### Chores

- `apps/time` is type-checked as a blocking CI step, and is included in the container build check and the registry wait (PRs #394, #299)
- Package-local lib imports throughout (PR #465)

### v16.2.0 (2026-09)

#### Features

- Liveness probe at `/healthz/live` and a Prometheus metrics endpoint at `/metrics` — see Infrastructure below

#### Fixes

- Moodle API, submissions repository and the assignments sync service now report failures through the logger rather than the console (PR #116)

### v16.1.8 (2026-09)

> `apps/time` has tracked the monorepo version since v16.0.0; the v1.0.0 entry
> below records its migration from the standalone repository.

#### Fixes

- Logging: assignment, calendar and learning-record tables now report load failures through the logger instead of failing silently (PR #173)
- Student cards linked to reader-relative paths and 404d on the Time origin; they now resolve against the reader (PR #226)

### v1.0.0 (2026-08)

- Migrated from standalone `tutors-time` repository into monorepo at `apps/time`
- Updated to Skeleton v5 theme system (cerberus/terminus/rose)
- Fix AG Grid v35 theming conflict — add `theme: "legacy"` to all grid instances

---

## Infrastructure

Cross-cutting changes that land in every application at once, rather than in
any single one. Versioned with the monorepo.

### Unreleased

### v18.2.0 (2027-01)

- The arm64 image of each app is built on a native arm64 runner and joined with the scanned amd64 one, instead of under QEMU emulation, which crashed at random and failed most builds of `main` (image-manifest) (PR #816)
- A guide to connecting Grafana to the production database, `operate/observability/grafana/PRODUCTION.md` (none) (PR #791)
- Grafana's reporting views apply when `calendar.id` is a date, and active time is reported in seconds, where it was 30 times too low. Run `operate/observability/grafana/sql/reporting_views.sql` again to pick it up (none) (PR #790)
- Every app moves from SvelteKit 3.1.1 to 3.5.3, the first line that accepts both TypeScript 6 and TypeScript 7.1; the Better Auth peer rule follows the pin and the workspace keeps one copy of Kit (sbom) (PR #757)
- Observability stack: Prometheus and Grafana publish their ports on 127.0.0.1 unless `OBSERVABILITY_BIND` is set, and Prometheus's unused lifecycle endpoints are off (Rule 1010) (none) (PR #824)

### v18.1.0 (2026-12)

- Grafana 13.3.2 to 13.4.0 in both observability stacks (`/observability` and `/observability/grafana`), from `mirror.gcr.io`, and Dependabot groups the compose images into one pull request a week instead of one per folder (none) (PR #676)
- Nothing is pulled from Docker Hub: the Node, Caddy and Grafana images come from `mirror.gcr.io` (Google's mirror of Docker Hub, the same digests), Prometheus from `quay.io/prometheus`, and CI's BuildKit, QEMU binfmt and k6 images from `mirror.gcr.io` pinned by digest; the Dockerfiles drop the `# syntax=docker/dockerfile:1` line. Docker Hub's anonymous limits and token errors failed "Build and scan" and "Container smoke" at random. `tests/conformance/no-docker-hub.test.ts` refuses a new explicit or implicit Docker Hub reference in a Dockerfile, compose file or workflow. Images are still published only to `quay.io/tutors-sdk`; the image layers are unchanged (image-manifest)

### v18.0.0 (2026-12)

- Development, CI, Netlify and container images use Node.js 26.13.0 LTS instead of Node 22; install the pinned pnpm version directly with npm because Node 26 no longer bundles Corepack. The devcontainer installs the same Node 26.13.0 release and Prometheus moves from 3.5.0 to 3.15.1 (runtime, image-manifest, sbom)
- Every image is built from the Node base image pinned by digest instead of the floating `node:22-bookworm-slim` tag, which moved node 22.23.3 to 22.23.4 under an unchanged commit; Dependabot bumps the digest in its own pull request (Rule 0667) (image-manifest, sbom) (PR #541)
- Every image declares a `HEALTHCHECK` on `/healthz/live` — the route the Kubernetes liveness and startup probes already use, run with `node` because the runtime image carries no curl, and honouring `PORT`. All four images previously declared none, which the release harness reported against production as well (Rule 0573) (image-hardening, image-manifest) (PR #501)
- `/metrics` carries the request SLIs from the first scrape: `http_requests_total` and every `http_request_duration_seconds` bucket are primed at zero for an unmatched GET. A labelled series was only created on the first request it counted, so an idle app looked uninstrumented — Tutors Time, which no harness journey visits, had neither SLI at all and could not be judged for availability or latency (Rule 0574) (metrics) (PR #501)
- Every published image carries an SLSA v1 build provenance attestation (build-provenance) (PR #502)
- On Netlify, all four apps set the one-year immutable `Cache-Control` on `/_app/immutable/*` instead of `/build/*`, a path SvelteKit never serves from. Production's hashed chunks went out with no cache header at all, while the container images sent it, so post-deploy reported 24 cache-control differences and stayed red. A conformance test now checks each app has exactly one immutable header and that it sits on SvelteKit's real asset path (headers) (PR #500)
- `/metrics` scrapes get no request log line. Only `/healthz` was ignored, so under user-workload monitoring two Prometheus replicas scraping every pod every 15s wrote eight signal-free `request.completed` lines a minute per pod. Two raw `process.stderr.write` calls in the model and time libraries are now `console.warn`, so every server line is JSON as deploy/README.md promises, and a malformed calendar no longer throws a `ReferenceError` out of its own catch block in the browser (logs) (PR #515)
- The compose and devcontainer images are pinned by digest, part of production hardening 1.3 (image-manifest) (PR #550)
- Production is pinned to 17.1.0: the four overlays and `release/deployed.json` name the rc.1 digests promoted for that release, on the commit tutors.dev has served since 3 November 2026. `deploy-pin-pr.yml` computed the same pins twice and both times failed to push its branch, so they were committed by hand (PR #573)
- Node moves to 26.13.1 and the Caddy 2 digest is refreshed in every image (sbom, image-manifest) (PR #616)
- Grafana 11.3.0 to 13.3.0 in `/observability/grafana` (PR #569)
- Grafana to 13.3.2 in `/observability`, matching the digest the other compose file already names (PR #627)
- Prometheus v3.15.1 to v3.16.0 in `/observability` (PR #598)
- The Node base image digest moves from `bc0a2af` to `add5c17` (image-manifest, sbom) (PR #586)
- Every release attaches the reader as static files, `tutors-reader-static-X.Y.Z.tar.gz` with its `SHA256SUMS`, built from the release's own tag so `version.json` names that commit. Releases previously attached only `rules.json` and the changelog (Rule 0776) (PR #608)
- Every release is installable as a dependency. Alongside the static reader and the per-target `tutors` programs, a release carries `tutors-release.json`: the one file an installer reads, naming the version, tag and commit, the `tutors` npm package and the Node the release was made with, with a download address and SHA-256 for each part. Tutors Studio is the first consumer, pinning a release in its own bundle file (Rules 0790-0793) (PR #622)
- Grafana to 13.3.2 in `/observability/grafana` (PR #628)
- The toolchain is pinned and every CI job has a timeout, part of production hardening 0.4/1.1 (PR #542)
- The deploy pin pull request is opened automatically once a release tag's images are published (PR #484)

### v17.0.0 (2026-10)

#### Breaking Changes

- **The runtime image ships no package manager.** `npm`, `npx`, `corepack` and `yarn` are removed from the runtime stage — npm's bundled `tar` and `brace-expansion` failed the Trivy gate and the runtime only runs `node build/index.js`. Anything that shells into a Tutors image to run a package manager breaks; the SBOM of each image loses 174 packages (Rule 0220) (sbom, image-manifest, vulns) (PRs #143, #376)
- **Two Supabase migrations must be applied before the deploy**, in this order. Both are additions only and the reader degrades rather than fails without them, but the saving they exist for is not realised until they are applied: `20261013_tutors_connect_latest_recent_index.sql` adds an index on `(course_id, received_at DESC)` for the online list, and `20261014_record_page_view_and_heartbeat.sql` adds the `record_page_view` and `record_heartbeat` functions (migration, persistence) (PRs #474, #475)

#### Features

- Container image build pipeline publishing `quay.io/tutors-sdk/tutors-{reader,catalogue,live,time}`, with Trivy scanning, cosign signing and SBOM attestation (image-manifest, sbom, build-provenance) (PRs #143, #279, #299, #334)
- A final version tag **promotes** the release candidate's judged image rather than rebuilding it, so the digest, signature and attestation that ship are the ones the release harness judged; an image that cannot be promoted is rebuilt and loudly marked as unjudged (build-provenance) (PRs #303, #351)
- The release harness is driven from this repository: release candidates are tagged and dispatched on every release-branch push, digests, `rules_url` and five runs are sent with the dispatch, and the harness's verdict is posted back onto the release pull request (PRs #280, #310, #312)
- `pnpm release:candidate`, `release/deployed.json` and the release SOP: one command from a commit to a harness report (Rules 0206-0213) (PR #355)
- The release changelog is generated from merged pull requests and the EARS Rules they moved, and published as the notes and assets of each candidate's prerelease (Rules 0190-0195) (PR #349)
- Production overlays are pinned by digest and the harness is told what is deployed after a rollout (PRs #298, #310)
- Migration expand/contract checks, so a destructive and unclaimed migration fails the release branch (migration) (PR #300)
- Service level objectives per app in `release/slo.yaml`, with one-hour and six-hour paging burn-rate alerts and a three-day ticket alert generated from them (Rules 0295-0299) (slo) (PR #448)
- A local Grafana stack for Tutors learning insights (PR #135)
- Route and Ingress components with per-substrate variants (PR #281)
- Deployment URLs are configured at runtime rather than baked at build. `PUBLIC_READER_ORIGIN`, `PUBLIC_LIVE_ORIGIN`, `PUBLIC_CATALOGUE_ORIGIN` and `PUBLIC_TIME_ORIGIN` are optional; set them where the apps are not on their default origins (network) (PR #365)
- Deterministic responses and a stable log and metrics shape, so the harness's A/A runs have no noise of their own to explain (`HARNESS_NOW`, `/version`, stable headers) (logs, metrics, headers, timing) (PRs #282, #283)

#### Fixes

- Row level security enabled on the public tables (persistence) (PR #317)

#### Chores

- Dependabot updates consolidated and future updates grouped, replacing the stream of single-package pull requests (sbom) (PRs #368, #412, #470, #479)

### v16.2.2 (2026-09)

#### Chores

- Testing guides rewritten (`guides/TESTING-OVERVIEW.md`, `guides/TESTING.md`, `tests/TESTING.md`), and the two nightly CI jobs left broken by the runway merges now pass; the broken nightly E2E job was dropped (PR #262)
- E2E accessibility run settles the page before the axe audit, removing a flaky colour-contrast failure (PR #257)

### v16.2.0 (2026-09)

#### Structured logging (PR #116)

- `@tutors/logger` gains a request logger: request lifecycle logs with a generated request id propagated through the server hooks of all four apps
- Liveness probe at `/healthz/live` in reader, live, time and catalogue, for container and Kubernetes health checks
- Console logging replaced with structured logger calls across the time app's server-side services

#### Containerisation (PR #229)

- `Dockerfile` and `compose.yaml` at the repository root, with `deploy/k8s` kustomize bases and per-app overlays for reader, live, time and catalogue
- Runtime configuration via `.env.example`; apps read their environment at container start rather than build time
- `svelte.config.js` in each app selects `adapter-node` when `SVELTEKIT_ADAPTER=node` and otherwise keeps `adapter-auto`, so the Netlify builds are unaffected by the container work
- Local standup documented in `docs/LOCAL-CONTAINERS.md`

#### Metrics and alerting (PR #144)

- New `@tutors/metrics` package: a Prometheus registry, request middleware and a `/metrics` endpoint served by all four apps
- Grafana alerting rules and a ServiceMonitor component for Prometheus Operator scraping under `observability/` and `deploy/k8s/components/`

---

## Development

Changes to how Tutors is specified, tested, reviewed and released. Nothing
here is visible to a student; it is listed so that a release's claims and
Rules can be traced to the work that introduced them.

### Unreleased

### v18.2.0 (2027-01)

- `release/claims.yaml` carries the 18.2.0 release cut's version bump (each image's package and the footer's version strip, which the forecast cannot see) and the locked card's readable text (Rule 0952), which rc.1 found unclaimed (none) (PR #842)
- The release pull request links the release harness's result: the "Release gate" check opens the verdict comment, and the comment opens the candidate's report page (none) (PR #815)
- ws moves to 8.23.4 and js-yaml to 4.3.3 and 3.15.3 for GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525 and GHSA-2xrw-5p2q-h55j (all high), which were failing the Dependency audit on main (sbom, vulns) (PR #818)
- The `tutors` npm package moves to 5.5.2, so the next release publishes what main has added to the program: npm already has a 5.5.1, published by hand from 5.5.0 with only the marpit fix, and `npm-publish.yml` skips a version npm has (none) (PR #812)
- `tutors build` works again when `tutors` is installed from npm: the package holds `@marp-team/marpit` below 3.2.4, which crashed it (sbom) (PR #808)
- The release-dispatch payload test builds its claims address from its own git fixture, so it passes in a fork too (none) (PR #787)
- The JSR forwarding packages are withdrawn: `tools/jsr-forward`, its publish script and the `jsr-forward` job in `npm-publish.yml` are removed, and Rules 0775 and 0807 retired. None was ever published, so JSR keeps serving the versions it already has, and no workflow sets up Deno (none) (PR #773)
- The i18n unit test takes its languages from `SUPPORTED_LOCALES`, so Hindi and any language added later are checked (none) (PR #788)
- `pnpm lint` lints with types: oxlint runs `oxlint-tsgolint` on TypeScript 7.1, so an unawaited promise, an `await` of something that is not one, a sort with no comparator and an object printed as `[object Object]` fail the lint; its 142 findings are fixed, and the Svelte content mapper moves to each app's `tsconfig.check.json` (sbom) (PR #777)
- Every translation is typed against the English messages, so `pnpm check` fails on a missing, extra or misspelt key (none) (PR #789)
- `pnpm typecheck` also checks the libraries and the `tutors` program under `src/` and everything under `tests/`, which nothing type-checked before; the 207 type errors it found are fixed, and `@types/archiver` is installed so the generator can be checked (sbom) (PR #775)
- The reader's server builds its database client in one module, and the architecture check fails any other (Rules 0108 and 0109) (none) (PR #792)
- The release workflow creates the `release/X.Y.Z` snapshot for Netlify when the branch does not exist yet: it reads gh's exit status instead of its output, because gh prints a 404's body to stdout, so on 18.1.0 it took the missing branch for one at another commit and made none; the snapshot tests' fake gh now answers a missing branch the same way (none) (PR #744)
- `pnpm typecheck` is one TypeScript 7 build (`tsc -b`) over the five web apps and `tools/scripts/`, which nothing type-checked before (sbom) (PR #662)
- The randomised quiz writer test no longer fails on a code fence left open: the format cannot carry one, and the writer refusing it now has its own cases (none) (PR #810)

- TypeScript 7.1 is the only TypeScript: svelte-check 4.8 checks the five web apps on it through `@sveltejs/ts-content-mapper`, the TypeScript 6 copy and the `@typescript/native` alias are gone, `pnpm typecheck` keeps `tools/scripts`, dependency-cruiser 18.9 reads TypeScript 7.1, the lockfile holds one copy of Svelte, and the type errors TypeScript 7.1 finds in fourteen shared UI components are fixed (sbom) (PR #765)
- TypeScript 7 is the compiler: `pnpm typecheck` runs its `tsc` over every web app in CI, and TypeScript 6 stays installed under the `typescript` name only for svelte-check, with a lint rule and an architecture test that stop code importing either (sbom) (PR #660)

- Linting no longer loads the `typescript` package: oxlint runs the core and TypeScript rules, ESLint stays for the Svelte rules behind a type-stripping parser, and the repo checks that read source parse it with oxc-parser, so a TypeScript major no longer waits on typescript-eslint (sbom) (PR #656)
- parse5 moves to 8.1.1 for CVE-2026-133245 (HIGH, fixed in 8.1.1), which was failing the Trivy scan on all four images. It reaches them through `isomorphic-dompurify` > `jsdom` in the reader, catalogue, live, time and ui-primitives (sbom, vulns) (PR #749)
- The Nightly job that mutates every library module may run for 180 minutes, up from 90: it needs about 80 and was cut off on 16, 18 and 21 December, which left those nights' quality records without mutation scores (none) (PR #753)
- The course HTML sanitizer, the links between the Tutors sites and the reduced-motion settings have tests of what they do: embeds from look-alike video hosts lose their address, links follow the operator's addresses, and nothing moves for a student who asked for that. `@tutors/ui-primitives` goes from 28% to 97% on mutation testing (none) (PR #759)
- Course search has tests of what a student sees after opening a result: the words marked, the scroll to the match in the text, following it while the page settles, and stopping once the student scrolls. `@tutors/ui-navigators` goes from 57% to 93% on mutation testing (none) (PR #761)
- minimatch moves to 11.0.30 for GHSA-p9q2-3w37-w9wr (moderate, fixed in 11.0.25), which was failing the Dependency audit on main (sbom, vulns) (PR #806)
- better-auth moves to 1.7.16, es-toolkit to 1.54.0 and postcss-selector-parser to 7.2.1 for GHSA-q747-mqgr-4gh7 (high), GHSA-mc5p-3gj7-h877 (high) and GHSA-67xj-gfww-g738 (moderate), which were failing the Dependency audit on main (sbom, vulns) (PR #802)
- Each release is signed: `release-assets.yml` attests every part, sums file and `tutors-release.json` with Sigstore build provenance, records it for `gh attestation verify` and attaches it as `tutors-X.Y.Z.sigstore.json` (Rule 0898) (none) (PR #704)

### v18.1.0 (2026-12)

- `release/claims.yaml` carries the 18.1.0 claims on main: the six the Main to RC forecast `sha-1a72ad5` traced to #654, #652, #681, #646 and #697, the release cut's version bump (each image's package and the footer's version strip, which the forecast cannot see), and hand-traced claims for the notebook code cell, the Code Style menu and the calendar's filter arrow under Rules 0829, 0830 and 0863, so the release pull request no longer depends on the claims job re-applying them (none) (PR #741)
- The release pull request shows its notes open, grouped Added, Fixed, Security, Reverts, Changed, Documentation and Testing with no commit type hidden, from `release-please--branches--main--components--tutors`; with the old `separate-pull-requests: false` release-please would not have tagged the merged release pull request (Rule 0951) (none) (PR #736)
- SonarCloud's maintainability findings are cleared: regular expressions that could backtrack in super-linear time are rewritten to match exactly the same strings (each fuzzed against the old one, with tests added where a module holds a mutation floor), `Number.parseInt`, `Number.parseFloat`, `Number.isNaN` and `Number.NaN` replace the globals, two object-literal default parameters and two exported `let` bindings go, and the dev container scripts test with `[[` (none) (PR #732)
- SonarCloud analyses from CI instead of its automatic analysis: a new `sonarcloud.yml` runs `SonarSource/sonarqube-scan-action` (pinned by SHA) on pushes to main, pull requests to main, every Saturday at 04:43 UTC and by hand, after `vitest run --coverage`, so SonarCloud imports `coverage/lcov.info`. `sonar-project.properties` replaces `.sonarcloud.properties` and classifies `tests/`, the Playwright suites and `*.test.*`/`*.spec.*` files as tests. Without `SONAR_TOKEN` (forks, Dependabot, before setup) the run leaves a notice and skips; `CI success` does not need it. Setup in docs/guides/testing/TESTING.md#sonarcloud (Rule 0941) (none) (PR #728)
- `AGENTS.md` gives coding agents the repository's rules in short form (issue first, protected branches, the area direction, EARS Rule ids, the checks and per-PR gates, test hazards), pointing to the documents that own each; `CLAUDE.md` imports it (none) (PR #726)
- Release automation reads the changelog and release claims from disk so large files no longer exceed the shell argument limit. (none)

- Releases can be cut by release-please, switched off until the repository variable `RELEASE_PLEASE` is `true`: it keeps one release pull request with the next semver version and its notes from the Conventional Commit titles, `release-please.yml` stamps that pull request's CHANGELOG.md, `release-dispatch.yml` cuts the release candidate from its head, and merging it tags `vX.Y.Z`, creates the GitHub release, promotes the judged images (`require_promotion`) and starts the assets and the npm publish. A new `pr-title.yml` checks that pull request titles are Conventional Commits; `release-claims.yml` runs on every pull request; `rc-validation.yml` and the `rc/**` triggers are gone. Merging the release pull request needs the new required "Release gate" commit status, which `release-harness-report.yml` turns green only when the harness passed a candidate of the release pull request's exact head (`release-gate.yml` passes every other pull request, and `release-please.yml` checks the gate again before it promotes anything); hotfixes go through the release pull request too, and `release-dispatch.yml` refuses `release/X.Y.Z` while the switch is on. A new `changelog-entry.yml` (`pnpm check:changelog-entry`) fails a pull request to main that adds no CHANGELOG.md line under `### Unreleased`, except the release pull request, `release/`, Dependabot and the deploy pin. With the switch on, `release-please.yml`'s new `claims` job applies the release harness's Main to RC forecast's proposed claims to `release/claims.yaml` on the release pull request after every rewrite and at 06:23 and 17:23 UTC (`pnpm release:claims:proposal`, from #680, Rules 0841-0844), and keeps one comment there with what it added, took out and still needs a person. After the gate and the image promotion, `release-please.yml` also keeps a read-only `release/X.Y.Z` branch at the `vX.Y.Z` tag's commit for Netlify's branch selector, and `release-dispatch.yml` skips such a snapshot push. A new `tutors-cli-version.yml` fails a pull request that changes what the `tutors` npm bundle compiles in (esbuild's input graph, `src/course` included) without a version npm does not have yet, unless a reviewer adds the `tutors-cli: no publish` label, and checks the release pull request against npm the same way. Design, counts and setup in docs/RELEASES.md; replaces #472 (Rules 0841-0844, 0906-0911, 0923-0935) (none) (PR #709)
- SonarCloud's vulnerability findings cleared: repo scripts hold the paths named on their command lines to the repository or the temporary folder (`tools/scripts/lib/confine.mjs`); the fixture file servers and the built-reader proxy stay inside their roots and pass on only known redirects; `mutation-pr.ts` starts Stryker without a PATH lookup; `scorecard-local.sh` downloads over HTTPS only; the devcontainer runs as `node`; `measure.py` takes only dates. Deliberate PATH lookups by repo tooling and the SHA-1 uses fixed by outside formats carry a NOSONAR note with the reason (none) (PR #727)

- The `tutors` npm package moves to 5.5.0, so the next release publishes what main has added to the program since 5.4.0 (the V022 and V023 validator warnings and the model, generator and starter fixes). npm already has 5.4.0, and `npm-publish.yml` skips a version npm already has (none)

- SonarCloud's reliability findings: every flagged `sort()` names a compare function, `byCodeUnit` (the order it already gave, so no golden, baseline or generated file moves), the BDD steps hold no object with a `then` property, each app's `app.html` has a fallback `<title>` after `%sveltekit.head%`, and two small rewrites in the checks. The 47 `css:S8778` findings in the apps' `app.css` are Tailwind v4 placing `@import` where it inlines it, not a defect, and are left to a SonarCloud exclusion (none) (PR #731)

### v18.0.0 (2026-12)

#### Features

- `pnpm ears:dashboard` writes `reports/ears-dashboard/index.html`: one self-contained page with every feature file, Rule and scenario, searchable and filterable by EARS pattern, area and audit status, each Rule linked to its source lines and to the steps or Playwright tests that prove it, plus the next free Rule id and a guide to writing a Rule built from the repo's own examples. It reuses `scripts/checks/ears-audit.ts` and its libraries rather than a second parser, so the page says what CI says. `--since <ref>` marks what changed; the `ears-audit` job uploads the page even when the audit fails and writes a pull request's changed Rules to the job summary (Rules 0510-0515) (PR #491)
- `pnpm deploy:pin X.Y.Z` archives the release's claims to `release/claims/<version>.yaml` and resets `release/claims.yaml` to `claims: []`, in the pin pull request, so the claims move exactly when production does. Once a release is production its claims describe production, and the next Main to RC forecast reports every one as matching nothing; 17.0.0's 43 claims were archived and reset by hand (Rules 0799, 0800) (none) (PR #636)
- How long an outside contributor waits for a maintainer's first response, measured by `pnpm community:first-response` against the 5 business days CONTRIBUTING.md promises, weekends excluded (none) (PR #638)

#### Fixes

- The reader pre-bundles the PDF viewer's dependencies again. They are declared by `@tutors/ui-components`, so the bare names in `apps/reader/vite.config.ts` resolved from nowhere and Vite skipped them; naming them through their owner (`@tutors/ui-components > pdfjs-dist`) restores the guard. Opening the browser reader used to send the dev server off to optimise `pdfjs-dist` mid-session and reload the page, which reset the reader the student had chosen and failed `@rule-0285` on any cold cache (PR #567)
- The Nightly is green for real, with no test skipped and no floor lowered. Mutation testing scored 21.96 because Vitest 5 matches a test name as `suite > test` while the Stryker runner joined names with spaces, so every mutant ran zero tests and survived; a pnpm patch makes the runner use Vitest's own `fullTestName`. The comprehensive run's dry run failed because mutating in place made the strict type check compile the instrumented sources, so `disableTypeChecks` now names only the files the run mutates. The mobile E2E journey looks for the topic heading in the navigation dialog rather than in the sidebar, which is hidden below 1024px. Stale floors are raised to what CI measured and thirteen new modules get floors (PR #504)
- The Nightly is green again after four causes, red on `main` every night since 29 October: the calendar journey matched a button name #545 had rewritten for WCAG 2.5.3 and now looks for the tip anywhere in the name, the end-to-end stack's clock, the mutation dry run, and a stale floor (PR #576)
- dompurify moves to 3.5.1 for CVE-2026-144292 (HIGH, fixed in 3.5.0), which was failing the Trivy scan on all four images. It reaches them through `isomorphic-dompurify` in the reader, catalogue, live, time and ui-primitives; the workspace override's floor moves from 3.4.17 to 3.5.0, still below 4 (sbom, vulns) (PR #643)
- The Nightly is green again after three further causes: it builds the time image the stack's signed-in half needs, two new unit tests kill the `lab-utils.ts` mutants, and `heatmap-layout.ts` gets a floor (sbom) (PR #544)
- Three advisories failing the dependency audit are cleared by bounded overrides — katex to 0.18.4, postcss-selector-parser to 7.1.6 — with a dated allowance for sprintf-js, which has no patched release and no input path through argparse's fixed help strings (PR #485)
- dompurify, undici, markdown-it, vite and happy-dom are patched to clear the advisories Trivy reports against the images, each override bounded to the same major (sbom) (PR #547)
- Signed-in, resilience and authorisation journeys; message contracts; migrations run against real Postgres; and mutation testing on pull requests rather than only nightly (29 Rules) (dom, network) (PR #520)
- Every executable scenario now sits under a Rule, and the future-facing specifications that described work not yet done are dropped (54 Rules) (PR #492)
- A CI job checks the CHANGELOG hint in a pull request's title against what the diff actually moves, and adds what the hint left out (3 Rules) (PR #539)
- The knip baseline is empty: the unused dependencies, files and exports it was suppressing are removed (sbom) (PR #490)
- The E2E journeys run nightly instead of on every pull request, which is where the signal is (PR #546)
- Every theme loads from one `styles/index.css` (PR #565)
- `Image` and `Icon` are mounted in a real render test rather than asserted on in isolation (PR #566)
- The dependencies group is bumped across two ecosystems (PR #513)
- Header comments on the production request path, so the files a reviewer reaches first say what they are for (PR #517)
- Documentation brought in line with main after the move to SvelteKit 3 (PR #516)

#### Chores

- 17.0.0 is released to main and production pinned to it (PR #483)
- Release claims: main's Live budget differences are claimed and 17.0.0's list archived as `release/claims/17.0.0.yaml` (PR #493); the Live budget RPCs are claimed on every harness journey (PR #512); and #327's claims are rewritten in the harness's scope shapes (PR #558)
- The release guide says the final `vX.Y.Z` tag is pushed by hand before anything is deployed, Netlify included, and gives the tree check that proves the tag ships the candidate's images. On 3 November 2026 tutors.dev was moved to the 17.1.0 candidate with no `v17.1.0` tag, so the pin pull request never opened and that night's harness and Nightly judged 17.0.0 (none) (PR #572)
- `tutors validate` is checked in CI against five real courses pinned by commit, rather than only against fixtures built to break each rule. Since a validation error stops a course's Netlify deploy, the rules now matter on courses nobody wrote for them (Rules 0758-0762) (PR #594)
- The libraries JSR lacks are published when a release is published, ordered so each comes after the Tutors libraries it imports (Rule 0775) (PR #607)
- The JSR forwarding packages are held behind the repository variable `PUBLISH_JSR_FORWARDERS`, which is unset, so a release publishes the `tutors` npm package and leaves JSR exactly as it is. A version on JSR can be yanked but never withdrawn, and a course naming no version would adopt a forwarder as soon as it appeared, so they wait until `npx tutors` has settled (Rule 0775) (none) (PR #666)
- The end-to-end stack's Node image moves from 26.13.0 to 26.14.0 (PR #649)

### v17.0.0 (2026-10)

#### Features

- **EARS Rules.** Behaviour is specified as numbered `Rule:` sentences in `tests/bdd/features/`, each proved by Gherkin scenarios bound to product code and audited for shape by `pnpm test:ears:audit`. A release claim cites the Rule it relies on. This release adds 176 Rules, listed in the release notes (Rules 0001-0018 and onward) (PRs #301, #277, #350)
- `pnpm release:harness` builds the harness dispatch from a local checkout, and a claim may cite its Rule by id through a published `rules.json` (PRs #307, #308)
- `pnpm release:quality` and a nightly quality record on the quality branch: each package's mutation score over the mutants of every module, marked changed against the production commit (Rules 0221-0225) (PR #382)
- `release/openvex.json` and `pnpm check:openvex`, checked in the same job as the claims (Rules 0226-0229) (PR #385)
- Holopin badge earning (PR #411)

#### Fixes

- `check:release-claims` accepts the harness's 19 claim artefacts, the policy and informing checks, claim lifetimes (`until`) and per-app `digests`, and rejects a malformed one by name (Rules 0230, 0231, 0234, 0235, 0236) (PRs #309, #388)
- Script output goes to the process streams, and the `no-console` ESLint rule is enforced with standardised error catching (PRs #287, #306)
- The Node-only log line is gone from the k6 reader traffic script (PR #337)

#### Chores

- Honest coverage floors and mutation floors, with a nightly mutation job over every library module; a floor two or more points below measured coverage fails until it is raised (Rules 0110-0119) (PRs #333, #335, #336, #340, #367, #423)
- Three type-check steps made blocking, and the built server smoked for ESM globals, 5xx on `/auth` and authentication enabled (PRs #269, #278, #295, #394, #459)
- `tutors.json` held to a schema in `@tutors/tutors-types`, to EARS Rules and to earlier releases, with a generator differential that fails on any unclaimed change to the generated corpus (Rules 0263-0270) (PR #421)
- Auth.js isolated behind an identity boundary, then removed after the Better Auth cutover (Rule 0253) (PRs #438, #461, #463)
- `ui-primitives` kept off the data and access packages; the primitives import no community type; the Node floor, JSR packages and specs brought into agreement with the code (PRs #339, #467)
- Architecture and process documentation: `guides/testing` and `guides/evolution` with an index, the release SOP matched to the harness as built, a repository root organised by concern, the daily A3 and readiness page, a graphify knowledge-graph report, an OpenSSF Baseline badge, and a note to delete leftover per-app `.env` files (PRs #284, #363, #366, #392, #398, #401, #413)
- Root `.editorconfig` and `.prettierrc` (PR #415)
- The create scaffolder's Deno tests run in CI, and Deno test steps count as runners (PR #275)

---

## Shared Packages

### v17.0.0 (2026-10)

> The JSR packages (`model`, `gen`, `time`, `tutors`, `tutors-lite`, `create`)
> remain published at 5.3.0. The changes below ship inside the apps at v17.0.0;
> the Unreleased section records earlier package changes still awaiting a JSR
> publish.

#### Features

- New `@tutors/tutors-types` package: the shared type surface, free of runtime dependencies, listing the same learning-object kinds and sentiments as `tutors-model-lib`, with an adoption plan (Rules 0130, 0131) (PR #418)

#### Fixes

- `gen`: a hidden learning object and its descendants are left out of the LLM text and PDF downloads the generator writes (Rule 0301) (PR #473)
- `model`: a course calendar is offered only when `calendar.yaml` lists at least one week (Rule 0284) (PR #445)
- `model`: a learning object with `order: 0` sorts first rather than last (PR #272)
- `model`: a search hit in one-line content comes back with its text (PR #270)
- `model`: the second and later matches in a search carry the right line, fence and language (PR #271)

#### Chores

- Vitest 5, vitest-cucumber 8 and markdown-it-deflist 4; TypeScript held at 6 (PR #479)

### Unreleased

### v18.2.0 (2027-01)

- `/metrics`: answers 403 when no `METRICS_TOKEN` is set, instead of being open to everyone; `METRICS_PUBLIC=TRUE` opens it for a private stack (Rule 1017) (network) (PR #830)
- `tutors import` takes folders only: the .mbz and .imscc imports are retired (none) (PR #721)
- `tutors`: the standard `netlify.toml` from `tutors create` and V011's `--fix` runs `npx --yes tutors validate && npx --yes tutors build`, without the `@5` pin, so a later major does not mean editing every course's build command again; the `tutors-validate` action's `version` defaults to empty, which runs npm's latest `tutors` (Rule 0762 retired) (none) (PR #740)

### v18.0.0 (2026-12)

- **Breaking change.** The course tools move from JSR and Deno to npm and Node. One `tutors` program is published to npm, so a course builds with `npx --yes tutors@5 build` using the Node a lecturer already has; `deno.json` and `deno.lock` are gone from the repository. **Nothing on JSR changes in this release**: the versions already published stay exactly as they are, so a course pinned to `jsr:@tutors/tutors@5.3.0`, or one naming no version, goes on building with the Deno code it runs today. Forwarding packages that would make the JSR names run the npm package are written and held back behind `PUBLISH_JSR_FORWARDERS` until `npx tutors` has settled, since a version on JSR can be yanked but never withdrawn. Educators are asked to move to `npx tutors`; those who do not are unaffected, and those who do get what is new (Rules 0130, 0723, 0744, 0762, 0775, 0778, 0790, 0804-0807) (sbom) (PR #641)

- `@tutors/course-rules`, the validator's rules core, with V001 to V006. It reads a course only through a five-method `FileSystemPort` and never writes, so the CLI, Tutors Studio, the reader wizard and CI all run byte-identical rules (Rules 0695-0700) (PR #579)
- A course with errors fails its Netlify deploy rather than only warning: the standard `netlify.toml` written by `tutors create`, the pattern and import paths and V011's `--fix` now runs `tutors validate` before the generator, so the deploy stops on exit status 1 and the log lists the findings. Warnings still deploy (Rule 0744) (PR #591)
- `tutors create` asks how the course is shaped — how many weeks, and how many lectures and practicals in each — and a supplied week replaces the pattern's own. The side unit still comes from the pattern (Rule 0742) (PR #588)
- The merged course-rules stack reaches `main`. #581 to #587 were each approved and merged into the branch below them rather than into `main`, so only #580 had landed: the `tutors validate` CLI, create patterns, course-rules warnings, the reader validate page, the rich-content checks and the real-course and sample-course fixes all arrive here (Rules 0696, 0698, 0706-0732, 0740, 0741, 0743) (sbom) (PR #589)
- `time`: a pluggable data source. `readerTimeSource(readerUrl)` reads a course's rows from the Tutors reader with the viewer's session; `supabaseTimeSource()` (the default) keeps reading the tables. New exports `setTutorsTimeSource`, `getTutorsTimeSource`, `TutorsTimeSourceError`; `getStudentDisplayInfo` takes the course id and no longer returns an email address
- `gen-lib` (`tutors`, `tutors-lite`): lab step ids come from the step's file name, so a course under a dotted directory (`.claude`, `~/.cache`, `my.courses`) no longer gets broken step ids and routes
- `gen-lib` (`tutors`, `tutors-lite`): titles no longer keep the space after `#` or a trailing `\r` from CRLF files. `llms/` file names are slugs of those titles, so they lose their stray leading and trailing dashes (`-simple--llms.txt` is now `simple-llms.txt`); the reader derives the same names from `tutors.json`
- `tutors-lite`: note pages no longer render a stray `s` after the note card
- `gen-lib` (`tutors`, `tutors-lite`): a folder whose name starts with no learning-object kind inside a topic or unit (`topic-1/drafts`) is no longer published as a learning object of its parent's kind; its files are still copied as assets, at any depth (#424, Rule 0268) (PR #425)
- `tutors-lite`: a build that does not produce a course ends unsuccessfully. A folder with no `course.md` reports it on stderr and exits nonzero, and a failed static generation exits nonzero without copying the course's assets, saying on stderr that `html/` is incomplete. Both used to print to stdout and exit 0, so a publishing script read a failed build as a success. The partial `html/` is left where it is (#529, Rules 0661, 0662) (none) (PR #536)
- `tutors-create`: the course creator refuses to scaffold over a destination that already exists — a folder, a regular file, or a symlink, even a dangling one. It writes nothing, names the conflicting path on stderr, prints no publishing steps and exits unsuccessfully; previously it overwrote an author's edited course with template text and reported success (#522, Rules 0647, 0648) (PR #531)
- `tutors-lite`: a static build renders with the templates of the release that is running, not whatever `raw.githubusercontent.com` served from `main`, and reports its own version rather than a placeholder. The templates were found by a path relative to the module and only when that module was a `file:` URL, so a build run from JSR downloaded all 29 `.vto` files from `main` and failed outright with no network. They now ship inside `@tutors/tutors-gen-lib` (Rules 0693, 0694) (none) (PR #575)
- `gen-lib`: the course tree is exposed before pruning. `buildTree` is now `buildUnprunedTree` plus `pruneTree`, and the package exports `readCourseTree`, `pruneCourseTree` and the `CourseTree` type, so a validator can name a folder of no known kind — a lecturer's `Week 3` or `Lab1` — that the generator discards. The generator still prunes (PR #578)
- `tutors validate` checks a course folder against `@tutors/course-rules` and prints every finding, as text, JSON or SARIF 2.1.0 for code scanning. Exit codes are 0 clean, 1 errors, 2 warnings under `--strict`, and 3 when the folder cannot be read or the arguments are wrong (Rules 0701-0705) (sbom) (PR #580)
- `tutors rewire` reorders, moves, retitles, hides, shows, removes and restores an item, and `validate --plan` prints the fixes as JSON without changing anything. The planners live in `@tutors/course-rules` beside `planFixes`, none of them writes, and each refuses what Tutors would not show — an order that mixes kinds, a unit outside the top of the course — in a lecturer's words (Rules 0745-0753, 0782-0784) (PR #592)
- `course-rules`: a V004 finding for a lab page that is not named as a step now carries a safe fix that renames it to a step name keeping its title, so an older course with a `solutions.md` beside its steps is one `--fix` away from deploying. A page already starting with a free number keeps it (Rules 0763, 0764) (PR #595)
- `gen-lib`: a rebuild writes only what changed. A copy whose destination already has the same size and modified time is skipped, and a PDF zip holding the same PDFs, none changed since it was written, is not rebuilt. On a course with 32 talk PDFs and 258 MB of `json/`, an unchanged rebuild fell from about 3.1 s to near zero (Rules 0766, 0767) (none) (PR #596)
- The corpus courses are built on Windows as well as Linux and the two are compared file by file, since that is where most lecturers and Tutors Studio build courses. Any file that differs, or that only one platform wrote, fails the check (Rule 0774) (PR #606)
- `@tutors/tutors-cli`: one `tutors` program whose `build`, `website`, `validate`, `import` and `create` commands import the generator, tutors-lite and tutors-create, compiled for every target in `targets.json` and attached to the release with `SHA256SUMS` (Rules 0777, 0778) (PR #609)
- `tutors import` reads a Moodle course backup (`.mbz`) or an IMS Common Cartridge (`.imscc`) in place of a folder. The zip, tar and XML readers are small and local, with `node:zlib` doing the decompression and no new dependency; encrypted, Zip64 and unknown compression methods are refused rather than half-read (Rules 0779-0781) (PR #612)
- `course-rules`: V021 warns when a page in a topic or learning object shows an image or links to a file outside its own folder, reported once per file. Tutors Studio composes courses by copying weeks and items between them, and a copy only works if its pages stay inside the folder that moves. Web addresses, anchors, root paths and examples inside code are skipped; a unit, side unit or course root is not checked (Rule 0785) (PR #618)

### v5.3.0 (2026-09)

- `model`: new `quiz` learning object type, registered in `simpleTypes` and `preOrder`. Without it the generator mistypes a `quiz-*` folder as its enclosing topic, so publishing this is what makes authored quizzes reachable
- `model`: new `pluraliseLoType` export, so a quiz wall reads "All quizzes" rather than "All quizs"
- `model`: quiz walls registered in `createWalls`
- Realign all JSR package versions (`model`, `time`, `gen`, `tutors`, `tutors-lite`, `create`) to 5.3.0

### v5.2.4 (2026-09)

- `tutors-create`: optional `.gitignore` and README in generated courses, offered by both the CLI prompts and the reader wizard (PR #197)

### v5.2.3 (2026-09)

- `tutors-create`: **Include calendar** and **Include enrollment** scaffold options (CLI prompts + reader wizard checkboxes); calendar off by default
- `tutors-create`: generated `calendar.yaml` provides a 12-week worked example with a reading-week break and assignments at weeks 6 and 12, plus a documentation link
- `tutors-create`: generated `enrollment.yaml` is fully commented, notes that the IDs are GitHub IDs and that `auth: 1` must be set in `properties.yaml`, and links the RBAC reference
- `tutors-create`: generated `properties.yaml` seeds `credits` with the course author and includes commented, documented examples for every supported property (including a custom `companions` map)
- Realign all JSR package versions (`model`, `time`, `gen`, `tutors`, `tutors-lite`, `create`) to 5.2.3

### v5.2.2 (2026-08)

- `tutors-create`: enriched scaffold — `netlify.toml`, `side.md`, and colour companion icons (PR #146)

### v5.2.1 (2026-08)

- `tutors-create`: runnable via `deno run` and prints its version in the CLI banner (PR #138)

### v5.2.0 (2026-08)

- New `tutors-create` course scaffolder: CLI and reader wizard sharing a common generator; full course template (units, side, talks, Marp, icons) with editable zip download (PR #114, #118, #119)
- Align all JSR package versions to 5.2.0 (PR #136)

### v5.1.0 (2026-08)

- Marp slide rendering support in tutors-lite static HTML generator
- Marp markdown-it guard in model-lib — skip markdown-it processing for Marp talks to prevent slide separator mangling
- Notebook rendering guard in model-lib — skip generic markdown conversion for notebooks (cells converted separately)
- Notebook static HTML rendering in tutors-lite (read-only cell display with syntax highlighting and output rendering)
- Cascading version alignment: `model-lib` 5.1.0, `gen-lib` 5.1.0, `tutors` 5.1.0, `tutors-lite` deps updated to ^5.1.0

### v5.0.6 (2026-08)

- Align all JSR package versions (`model`, `time`, `gen`, `tutors`) to 5.0.6

### Infrastructure

- GitHub Actions CI workflows (PR #25)
- Restore fuzz tests with dedicated `vitest.config.fuzz.ts` using threads pool (PR #30)
- Fix analytics service test assertions to match two-argument call signature
- Cap cookie override below 1.0.0 to preserve `parse`/`serialize` named exports required by `@sveltejs/kit`

---

## Pre-Monorepo History

> Entries below originate from [tutors-sdk/tutors](https://github.com/tutors-sdk/tutors) prior to the v16.0.0 monorepo migration.

## v16.0.0 (2026-08)

### Breaking Changes

- Monorepo migration: all packages consolidated into a single workspace repository
- Three-package UI architecture: `ui-primitives` → `ui-navigators` → `ui-components` (one-directional dependency)
- Navigator visibility now controlled via `hideNavigator` prop on `TutorsShell` rather than the `hideMainNavigator` rune (removed)
- Connect menu visibility now controlled via `showConnect` prop on `TutorsShell`

### Features

- Monorepo workspace architecture with layered package dependency graph
- `@tutors/ui-navigators` package: MainNavigator, SecondaryNavigator, Footer, layout switchers extracted from ui-components
- Route-based navigator hiding derived from `page.route.id` for lab, note, and tutorial routes
- Configurable connect menu: live and catalogue apps hide authentication/presence UI
- Tailwind CSS v4 `@source` directive for cross-package class scanning
- Comprehensive testing framework: 1323 tests across unit, BDD, component, contract, and fuzz tiers
- Mutation testing infrastructure with Stryker
- Testing guides and strategy documentation

### Upgrades

- Vite 6 → 8
- @sveltejs/vite-plugin-svelte 5 → 7
- @sveltejs/adapter-auto 3 → 7
- TypeScript 5.9 → 6.0
- Zod 3 → 4 (updated all internal API access patterns)
- pdfjs-dist updated with matching pdf.worker.min.mjs
- js-yaml 4 → 5, archiver 7 → 8, shiki-transformer-copy-button updated

### Fixes

- Cross-module `$state` reactivity: navigator hide/show broken after ui-navigators extraction, replaced with prop-based approach
- Navigator flash on lab step changes eliminated by using stable `page.route.id` instead of `currentLo` rune
- Tailwind not generating card image height classes from workspace packages — added `@source` for themes `.ts` files
- markdown-it rolled back to v14 due to @marp-team/marpit incompatibility with v15
- Stale `.svelte-kit` cache causing build failures after dependency rollbacks
- Card image sizing now properly constrained in portrait layout

### Infrastructure

- Prefetching disabled (`data-sveltekit-preload-data="off"`)
- SSR disabled on all 14 reader routes
- Netlify configs updated for live and catalogue apps (frozen lockfile, filter builds)
- Superseded gen tests removed (894 files)

## v15.2.0 (2026-07)

### Features

- Interactive notebook cells with solution hiding and Pyodide execution
- Jupyter Notebook support as a first-class content type
- Mermaid.js diagram rendering in course content
- Marp slide presentation support with server-side rendering
- Internationalization (i18n) support
- Accessibility improvements across components

### Fixes

- Marp rendering hang resolved by moving to server-side API endpoint
- Marp detection fix for production course JSON
- Memory leak fixes and type safety improvements
- XSS sanitization and security header hardening

### Infrastructure

- Comprehensive testing infrastructure with BDD/EARS and mutation testing (95 tests)
- Architecture document added
- Knip integration for unused code detection
- Loglevel logging system replacing console usage
- Security review tooling

## v14.0.0 (2025-07)

### Features

- Embedded video player with poster image support
- YouTube configuration for course content
- Podcast support and podcast wall view
- Tree view enhancements with unique nodes and expanded flags
- Sidebar independent scrolling
- HTTP protocol support for local hosting

### Fixes

- Breadcrumbs responsive behavior fixes
- Search result display fixes
- Lab navigation edge cases resolved

### Infrastructure

- Live view refactor
- Enrollment system changes

## v13.0.0 (2025-06)

### Features

- Refactor to use JSR tutors model package
- Export types for external consumption
- Additional asset types support

### Breaking Changes

- Remove base utils (consumers must migrate to new package)
- Icon navigation bar types moved to lo-types

## v12.0.0 (2024-01)

### Features

- SvelteKit 2 alignment
- Skeleton UI v2 to v4 migration
- Simulator implementation
- Sentiment system with emojis and status fields
- Auth rework: Auth0 to Supabase session management
- Presence system improvements (PartyKit integration)
- Student connect users
- Favorites system
- Animated footer redesign

### Fixes

- PDF rendering improvements
- Dark mode prose improvements
- Lab navigation fixes
- Various accessibility and ARIA fixes
- Search improvements (auto-focus, larger click targets)
- Course visit card improvements

### Infrastructure

- Tailwind configuration updates
- Package updates and version corrections (v12.2.0)

---

#### [2024-01-09]: Tutors 11.3.0

- Refactor: Services layer restructuring (#920)
  - Introduced barrel files for base, connect, and community services
  - Consolidated service types and re-export mechanisms
  - Improved code organization and maintainability

- Feature: Enhanced Card System (#917, #916, #910)
  - Introduced new card styles including landscape and circular options
  - Added fine-grained reactivity for better performance
  - Implemented persistent card style preferences
  - Simplified card layout and improved mobile responsiveness

- Feature: Live Integration Improvements (#914)
  - Enhanced live subsystem functionality
  - Improved time components and statistics display
  - Added conditional menu options based on course context
  - Updated stat formats and live system linking

- Refactor: Runes Management (#906)
  - Moved runes into appropriate service modules
  - Improved state management for course, theme, and layout
  - Simplified code style and theme management
  - Enhanced type safety and reduced complexity

- UI/UX Improvements
  - Enhanced lab navigation and article widths (#901)
  - Improved mobile responsiveness (#900)
  - Added scrollbar for LoContext Panel (#899)
  - Refined shell and footer components (#897)

- Fix: Course reader navigation improvements (#895)
- UI: Theme service enhancements

#### [2024-12-16]

- Feature: Layout Controls Enhancement
  - Converted layout controls to dropdown menu for better UX
  - Implemented Segmented control for layout menu
  - Improved wall display management
  - Enhanced icon bar functionality

- Fix: Navigation Improvements
  - Resolved scroll position reset between lab steps
  - Implemented smoother navigation experience
  - Enhanced user position tracking

- UI: Removed captured icon bar, replaced with standard implementation (#893)
- Feature: Layout controls converted to dropdown menu

#### [2024-12-14] : Tutors 11.2.0

- Feature: Copy/Paste Implementation (#892)
  - Added copy button for code blocks
  - Introduced new copy/paste button resources
  - Enhanced code block interaction
  - Improved user feedback for copy operations

- Refactor: Markdown Service Layer (#891)
  - Introduced dedicated markdown service interface
  - Improved code organization and maintainability
  - Enhanced markdown processing strategies
  - Streamlined service layer architecture

- UI: Code Theme Enhancements (#890, #889)
  - Removed highlight.js in favor of Shiki
  - Updated theme defaults and configurations
  - Added support for additional languages including Dockerfile
  - Refined code block presentation

#### [2024-12-12]

- Feature: Code Style System (#888)
  - Implemented Shiki code highlighting
  - Created comprehensive code theme selection
  - Introduced new markdown service architecture
  - Enhanced code block rendering performance

- Fix: Card Component Improvements (#886)
  - Enhanced card layout and responsiveness
  - Improved component architecture
  - Optimized rendering performance
  - Updated styling system

- Feature: Shiki code highlighting implementation (#887)
- Feature: Copy/Paste functionality for code blocks
- UI: Code theme updates and refinements

#### [2024-12-08]

- Feature: Adobe Panel integration (#884)
- Enhancement: PDF load timing updates
- UI: Footer and profile improvements

#### [2024-12-06]

- UI: Force theme implementation (#881)
- Refactor: UX taxonomy improvements (#880, #879)
- Feature: Theme persistence (#883, #882)
- Enhancement: Path handling improvements

#### [2024-12-04]

- Fix: Archives link correction (#878)
- Fix: Navigator improvements (#877)

#### [2024-12-03]

- Feature: Festive theme implementation (#876)
- UI: Particle effects added (#875)

#### [2024-12-02]

- UI: Animation system improvements (#874, #872)
- Feature: Festive theme enhancements (#873)

### 2024-11

#### [2024-11-28]

- UI: Links style improvements (#871, #870)
- Feature: Favorites system implementation (#869)

#### [2024-11-27]

- UI: Animated footer implementation (#868)
- UI: Theme updates and refinements (#867)
- Feature: Dynamic footer system (#866)
- Fix: Lab responsive design (#865)
- Fix: Theme persistence improvements (#864)

#### [2024-11-26]: Tutors 11.1.0

- UI: Theme system updates (#863, #862, #861)
- Fix: Theme persistence improvements (#860)
- Fix: Mode selection fix (#859)
- UI: Skeleton 3 implementation (#858, #857)

#### [2024-11-20]

- UI: Footer adjustments and refinements (#854, #851)
- Feature: Tutors time indicator reintroduction (#855)
- Enhancement: Footer adjustments (#852)

#### [2024-11-19]:

- Feature: Tutors time indicator implementation (#849)

#### [2024-11-18]: Tutors 11.0.0

- Fix: Netlify adapter improvements (#847)
- Fix: Terms and conditions updates (#846)
- Fix: Terms and netlify adapter (#848, #845)
- Release: Tutors 11 (#844)

### 2024-10

#### [2024-10-15]

- Feature: Cards layout update and improvements (#827, #826)
- Feature: Lab width improvements (#828)
- Enhancement: Note width adjustments

#### [2024-10-10]

- Feature: Charts logic update (#824, #822)
- Feature: Updated charts logic (#825)
- Enhancement: Navigation improvements

### 2024-09

#### [2024-09-27]

- Feature: Charts logic enhancement (#807)

#### [2024-09-16]

- Feature: Lab style improvements (#805, #803, #801)
- Feature: Lab styling improvements (#806)
- Enhancement: Context handling in labs

#### [2024-09-14]

- Feature: Tree context implementation (#799)
- Feature: Tree context implementation (#800)
- Enhancement: Navigation improvements

#### [2024-09-13]

- Feature: Nested topics support (#794)
- Fix: Analytics time tracking issues (#793)

#### [2024-09-05]

- Fix: Analytics time tracking improvements (#792, #790)

### 2024-08

#### [2024-08-30]

- Feature: Skeleton v2 migration (#461)
- Fix: Theme system improvements
- UI: Dyslexia theme implementation

#### [2024-08-17]

- Feature: Heatmap charts implementation
- Refactor: Analytics system improvements

### 2024-07

#### [2024-07-31]

- Feature: Generator Library
  - First draft of tutors-gen-html
  - Implemented tutors-gen-lib functionality
  - Enhanced build tasks and configurations

#### [2024-07-25]

- Feature: Authentication System
  - Implemented Supabase authentication
  - Added dashboard functionality
  - Enhanced user session management
  - Improved navigation and routing

#### [2024-07-20]

- Feature: Code Optimization
  - Enhanced course and LO utilities
  - Improved analytics service efficiency
  - Optimized listener management
  - Enhanced reader-lib models

#### [2024-07-15]

- Feature: TopDeck Implementation
  - Introduced unified top-level card deck display
  - Enhanced panel deck styling
  - Improved note card presentation
  - Optimized course and topic routes

#### [2024-07-10]

- Feature: Markdown Processing
  - Migrated to markdown-it with plugins
  - Added GitHub-style linkable headers
  - Enhanced code block rendering
  - Improved markdown utility functions

#### [2024-07-05]

- Feature: Client-Side Rendering
  - Implemented CSR for improved performance
  - Enhanced wall and talk components
  - Optimized lab rendering
  - Improved markdown processing

#### [2024-07-04]

- Enhancement: Video player width increase (#786)
- UI: Home page link improvements (#785)

#### [2024-07-08]

- Feature: Footer implementation (#787)

### 2024-06

#### [2024-06-30]

- Feature: Markdown Parser Enhancement
  - Improved initialization sequence
  - Enhanced KaTeX integration
  - Optimized parser performance
  - Added type definitions

#### [2024-06-25]

- Feature: Package Updates
  - Updated to latest SvelteKit version
  - Improved package dependencies
  - Enhanced version management
  - Fixed lab navigator filtering

#### [2024-06-20]

- Feature: Course Structure Improvements
  - Added side units to course home page
  - Enhanced units sidebar functionality
  - Improved course root structure
  - Better integration of side content

#### [2024-06-15]

- Fix: File Handling Improvements
  - Added support for key file types
  - Enhanced folder exclusion logic
  - Improved unknown LO type handling
  - Better image extension support

#### [2024-06-23]

- Fix: Analytics time tracking issues (#784, #783)

#### [2024-06-20]

- Fix: PDF version bump (#776)
- Documentation: Configuration update (#778)

#### [2024-06-11]

- Fix: Analytics time tracking improvements (#772, #771, #770)
- Fix: Simulator updates (#768, #767)

#### [2024-06-10]

- Fix: Analytics time improvements (#764, #763)

#### [2024-06-06]

- Fix: Analytics time tracking enhancements (#762, #761, #760)

#### [2024-06-05]

- Fix: Analytics time improvements (#759, #758)

#### [2024-06-04]

- Fix: Analytics time tracking updates (#757)

### 2024-05

#### [2024-05-31]

- Fix: Analytics time tracking improvements (#756, #755, #754, #753)

#### [2024-05-30]

- Development updates (#752)

#### [2024-05-28]

- Fix: Analytics time tracking enhancements (#751)
- Feature: Supabase and ECharts integration (#750)

#### [2024-05-17]

- Refactor: Theme reorganization (#746, #745)

#### [2024-05-15]

- Feature: Home page design update (#744, #743)

#### [2024-05-09]

- Refactor: Metrics system improvements (#741, #740)
- Refactor: Firebase metrics simplification (#739)

#### [2024-05-08]

- Fix: Supabase session handling (#738, #737, #736, #735)

### 2024-04

#### [2024-04-30]

- Feature: Server-Side Rendering Optimization
  - Set course and talk to SSR false by default
  - Improved performance and cost efficiency
  - Enhanced resource management

#### [2024-04-25]

- Feature: Image Support Enhancement
  - Improved image handling in panelnotes
  - Better image rendering and display
  - Enhanced test panel functionality

- Feature: Enhanced analytics system
- UI: Improved chart visualizations
- Fix: Various performance optimizations

### 2024-03

#### [2024-03-31]

- Feature: Learning Object Enhancements
  - Improved side units in walls
  - Enhanced talk functionality
  - Better lab content handling
  - Fixed phantom LOs implementation

#### [2024-03-25]

- Feature: UI/UX Improvements
  - Enhanced experience links organization
  - Improved loading animations
  - Better PDF handling with SSR
  - Enhanced popup store functionality

#### [2024-03-20]

- Feature: Dark Mode and Theme Updates
  - Enhanced dark mode implementation
  - Added additional icon functionality
  - Improved SSR compatibility
  - Updated theme builder

#### [2024-03-15]

- Feature: Skeleton Integration
  - Implemented ProgressRadial component
  - Added inspector functionality
  - Updated to Skeleton v1
  - Enhanced menu system with popups

#### [2024-03-10]

- Feature: Performance Optimizations
  - Enhanced presence system
  - Improved user summaries caching
  - Better subdomain support
  - Updated dependencies

#### [2024-03-05]

- Feature: Package Updates
  - Updated Vite to 4.2.0
  - Enhanced accessibility features
  - Added Holopin integration
  - Improved dark mode support

#### [2024-03-09]

- Feature: Labs as PDFs implementation (#734, #733, #732, #731, #730)

#### [2024-03-06]

- Development improvements (#728)

### 2024-02

#### [2024-02-28]

- Feature: Multi-domain Support
  - Added support for multiple subdomains
  - Enhanced course summary retrieval
  - Improved LO type determination
  - Updated route handling for web and GitHub

#### [2024-02-25]

- Feature: Auth0 Integration
  - Implemented Auth0 custom domain
  - Enhanced authentication flow
  - Improved security features

#### [2024-02-20]

- Feature: Storybook Integration
  - Initial Storybook setup
  - Added PR template and workflow
  - Enhanced build process
  - Updated package dependencies

#### [2024-02-15]

- Feature: Sidebar Enhancements
  - Added side-unit learning object
  - Improved sidebar support
  - Enhanced mobile lab navigation
  - Better unit URL support

#### [2024-02-10]

- Feature: Time Utilities
  - Added Tutors time utilities
  - Enhanced time tracking
  - Improved course catalogue
  - Updated time URL configuration

#### [2024-02-05]

- Feature: UI/UX Improvements
  - Enhanced mobile responsiveness
  - Updated theme builder
  - Improved card layouts
  - Added Valentine's theme

### 2024-01

#### [2024-01-31]

- Fix: Authentication page improvements (#696)
- Documentation: Contribution guidelines (#694)

#### [2024-01-27]

- Feature: Simulator implementation (#664, #663)

#### [2024-01-26]

- Feature: Simulator enhancements (#662, #661, #660, #659, #658)

#### [2024-01-25]

- Feature: Simulator improvements (#657, #656, #655, #654)

#### [2024-01-24]

- Fix: License and README updates (#652)

#### [2024-01-23]

- Fix: Remove anonymous users from active count (#650)

#### [2024-01-22]

- Feature: Edit button implementation (#648)

#### [2024-01-21]

- Fix: Source link improvements (#645)
- Documentation: Code of conduct (#643)
- Fix: README updates (#642)
- Feature: Mono-repo removal (#641)

#### [2024-01-19]

- Fix: Mobile links improvements (#638)
- Fix: Sticky lab navigation (#630)
- Fix: PartyKit initialization (#635)
- Fix: Anonymous environment support (#634)

#### [2024-01-18]

- Fix: Time calendar improvements (#631)
- Fix: Time profile updates (#628)
- Fix: Cypress tests (#624)

#### [2024-01-17]

- Fix: Grid styles (#626)
- Feature: Configuration updates (#625)

#### [2024-01-12]

- Fix: Add Vite plugin Svelte (#623)

#### [2024-01-09]

- Upgrade: Supabase authentication updates (#622)

## 2023

### 2023-12

#### [2023-12-17]

- Upgrade: Package updates (#620)

#### [2023-12-15]

- Fix: Tutors time rework (#617)

#### [2023-12-06]

- Feature: Enrollment support (#615)

### 2023-11

#### [2023-11-14]

- Fix: Remove backticks (#608)

#### [2023-11-08]

- Fix: Hide video in topic (#602)

#### [2023-11-06]

- Fix: Presence styling improvements (#600, #598, #595)
- Fix: Anonymous user avatar (#593)
- Fix: Live links (#591)
- Feature: PartyKit keys implementation (#590)
- Feature: Presence by student (#589)

#### [2023-11-05]

- Fix: Firebase initialization (#588)

#### [2023-11-04]

- Refactor: Presence system (#587, #586)

#### [2023-11-03]

- Feature: Replace live active with PartyKit (#585)
- Feature: Active PartyKit refactor (#584)

#### [2023-11-02]

- Feature: Active PartyKit implementation (#583)

#### [2023-11-01]

- Feature: PartyKit integration (#579)

### 2023-10

#### [2023-10-29]

- Fix: Log login details (#576)

#### [2023-10-26]

- Fix: Talk on course page (#574)

#### [2023-10-19]

- Feature: Mode type support (#568)

#### [2023-10-16]

- Feature: PKT files support (#564)

#### [2023-10-13]

- Refactor: Private support (#563)
- Fix: Generator file types (#562, #561)

#### [2023-10-09]

- Fix: Gallery updates (#557)
- Feature: Gallery implementation (#556)

#### [2023-10-08]

- Fix: Catalogue improvements (#555)

#### [2023-10-06]

- Refactor: Animation system cleanup (#554)

#### [2023-10-05]

- Fix: Undefined removal (#553)
- Fix: Portfolio improvements (#552)

### 2023-09

#### [2023-09-07]

- Feature: Enhanced Search Functionality
  - Implemented search across all labs and notes
  - Improved search result presentation
  - Added type "step" marking for lab steps

- Refactor: Card System Improvements
  - Streamlined card desk configurations
  - Enhanced user interface components
  - Improved performance and responsiveness

#### [2023-09-06]

- Feature: Calendar System Enhancement
  - Re-enabled calendar bar functionality
  - Improved calendar data loading from course model
  - Enhanced calendar integration

- Fix: CI/CD Pipeline
  - Updated Cypress test configurations
  - Improved test reliability and coverage
  - Enhanced build process efficiency

#### [2023-09-05]

- Feature: Union Model Implementation
  - Introduced new union-based type system
  - Improved model compatibility
  - Enhanced type safety across the application

- Fix: Course Navigation
  - Improved auto-numbering for labs
  - Enhanced properties loading from YAML
  - Fixed hash-based routing issues

#### [2023-09-04]

- Refactor: Model Architecture
  - Introduced new union-based model system
  - Improved service interactions
  - Enhanced type safety and maintainability

- Feature: Authentication Improvements
  - Enhanced login redirect handling
  - Improved user session management
  - Updated footer versioning system

#### [2023-09-01]

- Feature: Course Management
  - Added course addition functionality to dashboard
  - Implemented course deletion with confirmation
  - Added course accordion for better organization
  - Improved reactive updates for course list

### 2023-08

#### [2023-08-31]

- Feature: Version 3.1.0 Release
  - Major version bump with significant improvements
  - Enhanced type system implementation
  - Improved overall stability

#### [2023-08-30]

- Feature: Skeleton V2 Migration
  - Implemented new theming system
  - Added dyslexia theme support
  - Enhanced toast notifications
  - Removed legacy authentication systems

#### [2023-08-27]

- Refactor: CLI and Type System
  - Restructured types and decorators into models
  - Simplified creator generator package
  - Improved code organization and maintainability

#### [2023-08-24]

- Feature: Testing Infrastructure
  - Implemented Cypress test framework
  - Added comprehensive test coverage
  - Improved test reliability and maintainability

#### [2023-08-23]

- Feature: Social Integration
  - Added Discord integration to footer
  - Updated README with Discord information
  - Enhanced navigation button functionality

### 2023-07

#### [2023-07-31]

- Feature: Generator Library
  - First draft of tutors-gen-html
  - Implemented tutors-gen-lib functionality
  - Enhanced build tasks and configurations

#### [2023-07-25]

- Feature: Authentication System
  - Implemented Supabase authentication
  - Added dashboard functionality
  - Enhanced user session management
  - Improved navigation and routing

#### [2023-07-20]

- Feature: Code Optimization
  - Enhanced course and LO utilities
  - Improved analytics service efficiency
  - Optimized listener management
  - Enhanced reader-lib models

#### [2023-07-15]

- Feature: TopDeck Implementation
  - Introduced unified top-level card deck display
  - Enhanced panel deck styling
  - Improved note card presentation
  - Optimized course and topic routes

#### [2023-07-10]

- Feature: Markdown Processing
  - Migrated to markdown-it with plugins
  - Added GitHub-style linkable headers
  - Enhanced code block rendering
  - Improved markdown utility functions

#### [2023-07-05]

- Feature: Client-Side Rendering
  - Implemented CSR for improved performance
  - Enhanced wall and talk components
  - Optimized lab rendering
  - Improved markdown processing

### 2023-06

- Feature: Markdown processing improvements
- UI: Enhanced note card support
- Fix: Various UI and navigation fixes

### 2023-05

#### [2023-05-31]

- Feature: HEAnet Support
  - Re-enabled HEAnet integration
  - Enhanced network compatibility
  - Improved institutional access

#### [2023-05-30]

- Development updates (#752)

#### [2023-05-28]

- Fix: Analytics time tracking enhancements (#751)
- Feature: Supabase and ECharts integration (#750)

#### [2023-05-17]

- Refactor: Theme reorganization (#746, #745)

#### [2023-05-15]

- Feature: Home page design update (#744, #743)

#### [2023-05-09]

- Refactor: Metrics system improvements (#741, #740)
- Refactor: Firebase metrics simplification (#739)

#### [2023-05-08]

- Fix: Supabase session handling (#738, #737, #736, #735)

### 2023-04

#### [2023-04-30]

- Feature: Server-Side Rendering Optimization
  - Set course and talk to SSR false by default
  - Improved performance and cost efficiency
  - Enhanced resource management

#### [2023-04-25]

- Feature: Image Support Enhancement
  - Improved image handling in panelnotes
  - Better image rendering and display
  - Enhanced test panel functionality

- Feature: Enhanced analytics system
- UI: Improved chart visualizations
- Fix: Various performance optimizations

### 2023-03

#### [2023-03-18]

- Feature: Skeleton v1 update (#312)

### 2023-02

#### [2023-02-28]

- Dependency: Package updates (#298)

#### [2023-02-23]

- Fix: Generator improvements (#295, #294)
- Feature: Auth0 custom domain (#281)

#### [2023-02-22]

- Feature: Storybook implementation (#286)

#### [2023-02-21]

- Chore: Version bumps (#280)

#### [2023-02-14]

- Feature: Tutors time and skeleton updates (#269, #267)

#### [2023-02-08]

- Development improvements (#264, #263, #262)

#### [2023-02-07]

- Development updates (#261, #259, #258, #257)

#### [2023-02-04]

- Development enhancements (#252)

#### [2023-02-03]

- Feature: Autoplay videos (#248)

#### [2023-02-02]

- Feature: Skeleton 0.99.5 (#243)

### 2023-01

#### [2023-01-31]

- Feature: PWA Implementation
  - Added service worker support
  - Enhanced manifest configuration
  - Improved app installation flow
  - Added maskable icons

#### [2023-01-25]

- Feature: Theme System Updates
  - Enhanced seasonal themes
  - Improved dark mode support
  - Better text readability
  - Updated Halloween and dyslexia themes

#### [2023-01-20]

- Feature: Presence System
  - Enhanced online status tracking
  - Improved timer-based presence updates
  - Better event generation
  - Enhanced user session management

#### [2023-01-15]

- Feature: Lab Enhancements
  - Added copy code button
  - Improved enrollment system
  - Enhanced lab usage tracking
  - Better step navigation

#### [2023-01-10]

- Feature: UI/UX Improvements
  - Enhanced breadcrumb navigation
  - Updated Skeleton to 0.92.2
  - Improved dark mode persistence
  - Enhanced theme builder

#### [2023-01-05]

- Feature: SvelteKit Migration
  - Major update to SvelteKit
  - Enhanced SSR support
  - Improved PDF reader integration
  - Better note card handling

### 2022-12

#### [2022-12-31]

- Feature: End of Year Updates
  - Various bug fixes and improvements
  - Performance optimizations
  - Documentation updates
  - Package dependency updates

### 2022-11

- Feature: Course presence features
- UI: Student card redesign
- Enhancement: Navigation improvements

### 2022-10

- Feature: Search functionality
- UI: Card layout improvements
- Fix: Various bug fixes

### 2022-09

- Feature: Initial presence features
- UI: Course container improvements
- Enhancement: Loading animations

### 2022-08

#### [2022-08-22]

- Feature: Initial monorepo setup (#1)
- Chore: Initial dependency setup
- Feature: Basic course reader implementation

#### [2022-08-18]

- Initial repository setup
- Documentation: Added LICENSE and CODE_OF_CONDUCT.md

#### [2022-06-26]

- Initial commit
- Documentation: Created README.md
