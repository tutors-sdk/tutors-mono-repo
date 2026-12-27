<!--
Thanks for contributing. Fill in what applies and delete the rest.
Small PRs are reviewed faster: one logical change per PR.
-->

## What changed and why

<!-- One or two sentences. Link the issue: "Closes #123". -->

## Type of change

<!-- Delete the lines that do not apply. -->
- Bug fix
- New feature
- Documentation
- Refactor / chore
- Test only

## Checks I ran locally

These three are the minimum bar for any PR that touches code. Docs-only PRs can skip them.

- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] `pnpm check`

Everything else runs in CI or nightly and is **not** expected of you locally: fuzz, mutation, contract, e2e, accessibility and release suites. If CI reports a failure in one of those, a maintainer will help you read it.

## If this changes the UI

- [ ] Screenshot or short recording attached (before and after if it is a visual change)
- [ ] Checked in light and dark mode
- [ ] Keyboard-reachable; no new axe violations on http://localhost:5173/course/reference-course

## If this adds or changes behaviour

- [ ] A test covers it (see [docs/guides/testing/TESTING-OVERVIEW.md](https://github.com/tutors-sdk/tutors-mono-repo/blob/main/docs/guides/testing/TESTING-OVERVIEW.md) for which tier)
- [ ] An EARS `Rule:` states it, with a `@rule-NNNN` id no open PR uses; see [New behaviour needs an EARS Rule](https://github.com/tutors-sdk/tutors-mono-repo/blob/main/CONTRIBUTING.md#new-behaviour-needs-an-ears-rule)
- [ ] Docs updated if a documented behaviour changed

## CHANGELOG

- [ ] This PR adds its own line to `CHANGELOG.md` under its section's `### Unreleased` heading, ending with the artefacts it moves and the PR number, e.g. `- Nav bar: link contrast raised to 4.5:1 (axe, dom) (PR #301)`, or `(none)` if nothing observable should differ. CI fails a PR without one (`changelog-entry.yml`); see [Changelog Entries](https://github.com/tutors-sdk/tutors-mono-repo/blob/main/CONTRIBUTING.md#changelog-entries)

## If a student, lecturer or operator can observe the change

- [ ] The CHANGELOG line names the artefacts it moves, e.g. `(axe, dom)`, and so does the title's hint. CI adds `sbom`, `image-manifest` or `logs` to the title when the diff moves them
- [ ] A migration under `operate/supabase/migrations/` is expand-only and `pnpm check:migrations` passes; see [docs/guides/MIGRATIONS.md](https://github.com/tutors-sdk/tutors-mono-repo/blob/main/docs/guides/MIGRATIONS.md)

## Anything the reviewer should know

<!-- Trade-offs, follow-ups, things you were unsure about. Unsure is fine; say so. -->
