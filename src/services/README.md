# src/services

Behaviour and integrations: loading a course, reaching data, time tracking, presence and sign-in.

| Folder                        | Package                      | What it is                                                                                                      |
| ----------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `course`                      | `@tutors/course`             | Loads `tutors.json`, builds the course tree and renders markdown                                                |
| `data`                        | `@tutors/data-api`           | The typed data API browser code uses for personal data ([SERVER-WRITES.md](../../docs/guides/SERVER-WRITES.md)) |
| `time`                        | `@tutors/tutors-time-lib`    | Time-tracking utilities                                                                                         |
| `community`                   | `@tutors/community`          | Presence and community features                                                                                 |
| `community/realtime`          | `@tutors/realtime`           | The Realtime port: topics, the adapter contract and a budgeted gateway                                          |
| `community/realtime-supabase` | `@tutors/realtime-supabase`  | The Supabase adapter for `@tutors/realtime`                                                                     |
| `feedback`                    | `@tutors/feedback`           | Lecturer feedback on lab steps: annotations, explanations, the `/api/feedback` handler and its store            |
| `identity/connect`            | `@tutors/connect`            | Profiles, course activity, and the sign-in and sign-out port                                                    |
| `identity/sveltekit`          | `@tutors/identity-sveltekit` | The Better Auth server and browser adapter                                                                      |

**Imports:** from `src/course`, `src/platform` and `src/services`. `course` still reads the icon
library from `src/ui/themes`; that one is listed in `tests/architecture/known-violations.txt`.

Tests are under `tests/`, by kind rather than by area; [tests/TESTING.md](../../tests/TESTING.md) maps them.

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) lists every package with who uses it, and explains the rules that hold the areas apart.
