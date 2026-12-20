# src/platform

What every app needs and no feature owns: configuration, identity contracts, logging, metrics, access
rules and runtime seams.

| Folder       | Package              | What it is                                                                  |
| ------------ | -------------------- | --------------------------------------------------------------------------- |
| `app-config` | `@tutors/app-config` | Shared Vite and SvelteKit options, and the environment contract             |
| `identity`   | `@tutors/identity`   | Verified actor and session contracts, with no framework or database imports |
| `i18n`       | `@tutors/i18n`       | Translations (six locales)                                                  |
| `logger`     | `@tutors/logger`     | Logging, and the server request logger                                      |
| `metrics`    | `@tutors/metrics`    | Prometheus registry, request middleware and `/metrics`                      |
| `privacy`    | `@tutors/privacy`    | Consent management                                                          |
| `rbac`       | `@tutors/rbac`       | Roles and content locking ([RBAC.md](../../docs/guides/RBAC.md))            |
| `runes`      | `@tutors/runes`      | Svelte 5 state shared across packages                                       |
| `runtime`    | `@tutors/runtime`    | The server clock and the `/version` endpoint                                |

**Imports:** from `src/course` and `src/platform`. `rbac` still reads from `src/services` in two
places; both are listed in `tests/architecture/known-violations.txt` until they are fixed.

Tests are under `tests/`, by kind rather than by area; [tests/TESTING.md](../../tests/TESTING.md) maps them.

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) lists every package with who uses it, and explains the rules that hold the areas apart.
