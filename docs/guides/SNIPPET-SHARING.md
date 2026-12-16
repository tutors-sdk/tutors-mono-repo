# Snippet sharing and course notices (issues #155 and #78)

Two small classroom tools, both carried by the reader's server.

- **Snippets (#155).** A signed-in student shares a snippet (an error, some output, a few lines of code) with
  their course's educators. It is stored for **48 hours** and then deleted.
- **Notices (#78).** An educator sends a short notice that everyone reading the course sees as a toast.

Both are off in anonymous mode (`PUBLIC_ANON_MODE=TRUE`).

## How it works

```
Student (reader)              Reader's server                              Educator
────────────────              ───────────────                              ────────
"Share snippet" ──POST /api/gists──► session login (locals.actor)
                                     size, three an hour
                                     INSERT course_gists (service key)
                                     publish snippets:<course> ──ping──►  time app /<course>/gists
                                                                          reads GET /api/gists again
                                     GET /api/gists?courseId= ◄─────────  (reader cookie, CORS)
                                     educator check (analytics:view)

Educator panel ──POST /api/courses/<course>/notices──► educator check (broadcast), one a minute
                                     publish notices:<course> ──notice──► every reader of the course: toast
```

- **Browsers never publish.** The reader's server publishes on two topics from `@tutors/realtime`:
  `topics.courseNotices(courseId)` and `topics.courseSnippets(courseId)`
  (`src/services/community/src/services/course-signals.server.ts`). Readers and the snippet page only
  listen (`course-signals.ts`, through the tab's one Realtime gateway).
- **The snippet ping names no one.** It carries an id, the course and the time, nothing else: anyone who
  joins the topic can read it. The dashboard fetches the snippets through the reader's authorised route.
  `SnippetSharedSchema` in `tests/contract/support/schemas.ts` is strict, so a new field fails the contract.
- **Who is an educator** is the reader's one authorization module (`src/apps/reader/src/lib/server/api/access.ts`):
  the `educators:` list of the course's published `enrollment.yaml`, or `PRIVATE_TUTORS_ADMINS`.
  `tests/contract/course/enrollment-publication.contract.test.ts` proves the build still publishes that list.
- **The time app has no keys of its own** for this. Its snippet page reads `GET /api/gists` from
  `PUBLIC_READER_URL` with the reader's session cookie; the reader must list the time app's origin in
  `PRIVATE_API_ALLOWED_ORIGINS`.

## Limits

| What | Limit | Where |
| --- | --- | --- |
| Snippet size | 400 KB | `MAX_SNIPPET_BYTES`, `src/apps/reader/src/lib/server/api/snippets.ts` (413) |
| Snippets per student per course | 3 an hour | `SNIPPETS_PER_HOUR` (429) |
| Snippet lifetime | 48 hours | `SNIPPET_TTL_MS`; reads skip expired rows, `.github/workflows/gist-cleanup.yml` deletes them |
| Notices per educator per course | 1 a minute | `noticeLimiter` (429); kept per server process |
| Notice | title 80, message 280, button label 24 characters; link a path or http(s) | `/api/courses/[courseid]/notices` (400) |

## Storage

`operate/supabase/migrations/20261216000100_create_course_gists.sql` creates `course_gists`, with row level security on
and **no anon policy**: only the reader's server, with the service-role key, reads or writes it.
The cleanup job needs the repository secret `SUPABASE_SERVICE_ROLE_KEY` and the variable `PUBLIC_SUPABASE_URL`.

## Why snippets are not GitHub gists

An earlier design stored each snippet as a secret gist owned by the student. That needed the account-wide
`gist` OAuth scope, kept each student's token for 48 hours to delete the gist later, and a secret gist is only
unguessable, not private. Snippets live in one database row instead; the sign-in scope is unchanged.
