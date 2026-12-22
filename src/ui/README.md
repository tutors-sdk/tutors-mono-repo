# src/ui

Svelte components and styles. The apps import their source directly: there is no build step.

| Folder          | Package                 | What it is                                                           |
| --------------- | ----------------------- | -------------------------------------------------------------------- |
| `primitives`    | `@tutors/ui-primitives` | Leaf components: icon, image, menu, sidebar, toasts                  |
| `navigation`    | `@tutors/ui-navigators` | Navigation chrome: the navigators, footer and `TutorsShell`          |
| `components`    | `@tutors/ui-components` | Cards, learning-object views, time views and the shared `styles.css` |
| `themes`        | `@tutors/themes`        | Themes, icon sets and card styles                                    |
| `accessibility` | `@tutors/a11y`          | Accessibility utilities                                              |
| `tours`         | `@tutors/tour`          | Guided product tours                                                 |

Inside `components/src`: `content` is what a learning object shows (`content/quiz` the quiz), `layout`
the cards and the panels that hold them, `structure` the pages, `time` the time views and `validation`
the validator's views.

**Imports:** from any area but `src/apps`. Within this area, `components → navigation → primitives`,
one way only, and primitives
import no data or access package (`@tutors/community`, `@tutors/connect`, `@tutors/data-api`, `@tutors/rbac`).

Tests are under `tests/`, by kind rather than by area; [tests/TESTING.md](../../tests/TESTING.md) maps them.

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) lists every package with who uses it, and explains the rules that hold the areas apart.
