# src/course

What a course is, and the tools that make one. Nothing here knows about the browser or the database.

| Folder                  | Package                    | What it is                                                                                                  |
| ----------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `types`                 | `@tutors/tutors-types`     | The shared types every area uses. It imports nothing ([SHARED-TYPES.md](../../docs/guides/SHARED-TYPES.md)) |
| `model`                 | `@tutors/tutors-model-lib` | The course tree and its utilities                                                                           |
| `rules`                 | `@tutors/course-rules`     | The course checks the validator, the reader wizard and the CLI share                                        |
| `generator`             | `@tutors/tutors-gen-lib`   | Turns a course folder into a course                                                                         |
| `generator/tutors`      | `@tutors/tutors`           | The generator that writes `tutors.json`                                                                     |
| `generator/tutors-lite` | `@tutors/tutors-lite`      | The static HTML generator                                                                                   |
| `creation`              | `@tutors/tutors-create`    | The course scaffolder                                                                                       |
| `lab-check`             | `@tutors/lab-check`        | Follows a lab's notes as a student would and reports the steps that fail                                    |
| `quiz`                  | `@tutors/quiz`             | Reads quizzes written in course markdown, and scores answers                                                |

**Imports:** only from `src/course`. This is the first area in `course ← platform ← services ← ui ← apps`.

Tests are under `tests/`, by kind rather than by area; [tests/TESTING.md](../../tests/TESTING.md) maps them.

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) lists every package with who uses it, and explains the rules that hold the areas apart.
