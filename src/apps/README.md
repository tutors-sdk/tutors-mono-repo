# src/apps

What people run: the five SvelteKit apps, the `tutors` command-line program and the Tutors Live ingest consumer.

| Folder      | Package              | What it is                                                             | Dev port |
| ----------- | -------------------- | ---------------------------------------------------------------------- | -------- |
| `reader`    | `tutors-reader`      | The course reader, the app behind tutors.dev                           | 5173     |
| `catalogue` | `tutors-catalogue`   | Course catalogue                                                       | 5175     |
| `live`      | `tutors-live`        | Live dashboard: presence, stats and heat maps, and the `/api/live/*` read API | 5174     |
| `time`      | `tutors-time`        | Student activity and time-tracking dashboard                           | 5176     |
| `validator` | `tutors-validator`   | Published course and local ZIP validation                              | 5177     |
| `cli`       | `@tutors/tutors-cli` | The `tutors` program; `cli/npm/tutors` publishes it to npm as `tutors` |          |
| `live-ingest` | `@tutors/live-ingest` | Consumes `tutors.live.*` from the message bus into Valkey and TimescaleDB; a Node service deployed as its own image ([README](live-ingest/README.md)) | |

An app may import from any area. Apps never import from each other: share code through a package in
another area instead.

Each app's routes are in `<app>/src/routes`, and its browser tests, where it has
them, in `<app>/tests/e2e`.

Start with the reader: [docs/COURSE-PAGE-WALKTHROUGH.md](../../docs/COURSE-PAGE-WALKTHROUGH.md) follows
one course page from URL to screen.
