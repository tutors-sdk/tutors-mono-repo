# Design: the mono-repo in the shape of rung 10

**Status:** approved 2026-12-16. Target shape: [rung 10 of the Tutors ladder](https://github.com/tutors-sdk/tutors-ladder-repo/tree/main/rung-10).
**Baseline:** `tutors-mono-repo` `main` at `378ff0d7` (18.0.0).

## Goal

A new contributor can open the repository, guess where something lives, and be right. The PR moves
files and updates what points at them. **It changes no behaviour and renames no package.**

Rung 10 sets the shape. PR #482 (hexagonal architecture) is not the target and is not a dependency.

## What a contributor sees

|                          | Today                                                                                   | After                                  |
| ------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------- |
| Entries at the root      | 52                                                                                      | 34 (33, plus `.git-blame-ignore-revs`) |
| Where product code lives | `apps/`, `packages/jsr/`, `packages/svelte/`, `packages/svelte/utils/`, `packages/npm/` | `src/`                                 |
| How it is grouped        | by packaging technology (`jsr`, though JSR is retired)                                  | by what it does                        |

```text
src/
├─ apps/        reader · catalogue · live · time · validator · cli
├─ course/      types · model · rules · generator · creation · quiz
├─ ui/          primitives · components · navigation · themes · accessibility · tours
├─ services/    course · data · time · community · identity
└─ platform/    app-config · identity · i18n · logger · metrics · privacy · rbac · runes · runtime
tests/          unchanged
tools/          scripts/ · config/ · patches/ · jsr-forward/
operate/        deploy/ · observability/ · supabase/
reports/        api/ (was etc/)
docs/           + guides/ · ARCHITECTURE.md · DESIGN.md
release/        unchanged (see "The release harness")
```

## The move

### Source

| From                                                               | To                                                    |
| ------------------------------------------------------------------ | ----------------------------------------------------- |
| `apps/*`                                                           | `src/apps/*`                                          |
| `packages/jsr/tutors-cli`, `packages/npm/tutors`                   | `src/apps/cli`, `src/apps/cli/npm/tutors`             |
| `packages/jsr/{types,model,course-rules,create}`                   | `src/course/{types,model,rules,creation}`             |
| `packages/jsr/gen`, `tutors`, `tutors-lite`                        | `src/course/generator`, `…/tutors`, `…/tutors-lite`   |
| `packages/svelte/quiz`                                             | `src/course/quiz`                                     |
| `packages/svelte/ui-{primitives,components,navigators}`            | `src/ui/{primitives,components,navigation}`           |
| `packages/svelte/themes`, `utils/a11y`, `utils/tour`               | `src/ui/{themes,accessibility,tours}`                 |
| `packages/svelte/course`, `data-api`, `packages/jsr/time`          | `src/services/{course,data,time}`                     |
| `packages/svelte/community`                                        | `src/services/community`                              |
| `packages/jsr/realtime`, `packages/svelte/realtime-supabase`       | `src/services/community/{realtime,realtime-supabase}` |
| `packages/svelte/connect`, `identity-sveltekit`                    | `src/services/identity/{connect,sveltekit}`           |
| `packages/jsr/identity`, `packages/svelte/app-config`, `runes`     | `src/platform/{identity,app-config,runes}`            |
| `packages/svelte/utils/{i18n,logger,metrics,privacy,rbac,runtime}` | `src/platform/*`                                      |

Inside `ui/components`, `learning-objects/{content,layout,structure}` becomes
`{content,layout,structure}` and `quiz/` becomes `content/quiz/`, as in rung 10. This is the only
change to import paths.

### Root

| From                                                                                 | To                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------------- |
| `scripts`, `patches`, `packages/jsr-forward`                                         | `tools/{scripts,patches,jsr-forward}`     |
| Stryker, knip, dependency-cruiser, e2e-stack and secondary Vitest configs (10 files) | `tools/config`                            |
| `deploy`, `observability`, `supabase`                                                | `operate/*`                               |
| `etc`                                                                                | `reports/api`                             |
| `guides`, `ARCHITECTURE.md`, `DESIGN.md`                                             | `docs/`                                   |
| `SECURITY.md`, `CODE_OF_CONDUCT.md`                                                  | `.github/`, where GitHub still finds them |

`proposal.md` is left alone. `docs/slo.md` stays where it is, because 28 links point at its GitHub address.

## Boundaries

The existing fine-grained layer rules stay, with new paths. One rule is added on top, and it is the
one a newcomer needs:

> `course ← platform ← services ← ui ← apps`. Import from your own area or one to its left.

Rung 10's code breaks it in three places. They go on the existing shrink-only list in
`known-violations.txt`, each with a follow-up issue. Fixing them here would change behaviour.

| Import                                                 | Likely fix                  |
| ------------------------------------------------------ | --------------------------- |
| `platform/rbac` → `services/community`                 | pass the lock store in      |
| `platform/rbac` → `services/data`                      | the same change             |
| `services/course` → `ui/themes` (already listed today) | register icons from the app |

## How it is built

**The move is a script, not a hand edit.** `tools/scripts/restructure/` holds the path map and a
program that applies it: `git mv`, then rewrite references. This gives three things:

1. **A fresh PR on merge day.** Re-run it on the latest `main` instead of resolving conflicts.
2. **A way across for open PRs.** There are 26, and at least 18 touch `apps/` or `packages/`. Each
   author runs the same script on their branch, then merges `main`.
3. **An up-to-date rung 10**, generated from the result (ladder PR L10).

The script is deleted once the open PRs have crossed.

### Commits

1. The script and its tests.
2. Pure renames, with no content changes, so `git log --follow` and blame survive.
3. Rewritten references: workspace globs, aliases, configs, workflows, Dockerfile, CODEOWNERS,
   and the baselines keyed by path.
4. Hand edits the rewrite cannot make: tools that read an older ref learn both layouts (see
   "As built" below).
5. The area rule and its fixtures.
6. Onboarding: a short README map, a README in each of the five areas, and an updated
   CONTRIBUTING and course-page walkthrough.

**Merge with a merge commit, not a squash.** A squash would fold commits 2 and 3 together and lose
much of the rename history. Commit 3 goes in `.git-blame-ignore-revs`.

## Proof that nothing changed

- All five apps built before and after: same routes, same file list, and same content once hashes
  and paths are normalised.
- `npx tutors` and the static generator give byte-identical output on the corpus courses.
- API reports identical apart from their location.
- Every coverage, mutation and bundle floor keeps its number; only its key changes.
- The same number of tests run, with the same results.
- CI success is green, and the container image workflow builds all five apps.

Nightly is **already red** on `main` (mutation testing and the E2E journeys on 15 December), so it
is compared with that baseline rather than required to be green.

## Risks outside the repository

**1. Netlify.** Each app has its own `netlify.toml`. If a site's _Package directory_ is set in the
Netlify UI, it must change from `apps/<app>` to `src/apps/<app>` at merge, or that site stops
deploying. The repository cannot show or change this. Eamonn will check all five sites
and make the change; the PR must not merge before that is arranged.

**2. The release harness.** `tutors-release-harness` reads this repository by path.

- It fetches `release/claims.yaml`, `openvex.json`, `slo.yaml` and `deployed.json`. **So `release/`
  stays at the root**, the one difference from rung 10. It can move later with a harness release.
- Its attribution matches `apps/<app>/**` and `packages/**`, and its validate command opens files
  under `packages/jsr/`. It needs a small companion PR that accepts **both** layouts, because it
  compares an old release with a new candidate. That merges first.

**3. Timing.** 18.0.0 shipped on 12 December, so the start of this cycle is a good window. Avoid
merging while a release candidate is open.

`tutors-studio` mentions old paths in four documents and one CSS file; these need checking, and the
documents a follow-up.

## For authors of open pull requests

Run the same script on your branch, then tell git your branch already has the move. Git then
merges only your own changes. Use a merge, not a rebase: the steps rely on merge history.

```bash
git fetch origin
git checkout my-branch
R=$(git show origin/main:.git-blame-ignore-revs | grep -oE '^[0-9a-f]{40}' | tail -1)  # the rewrite commit

git merge "$R~3"     # 1. main just before the move. Resolve any conflicts as usual: they are not the move's.
git merge "$R~2"     # 2. the commit that adds the script (never conflicts)
node tools/scripts/restructure/restructure.mjs   # 3. move and rewrite your branch
git commit -m "chore(repo): move this branch to the src/<area> layout"
git merge -s ours "$R" -m "Merge the move: this branch already has it"   # 4. record that
git merge origin/main   # 5. the rest of main: only real conflicts are left
pnpm install
```

Step 4 is safe because step 3 ran the same script on the same tree plus your changes, so your branch
already holds everything `$R` changed. Files your branch adds under `apps/` or `packages/` move with
the rest. `node tools/scripts/restructure/restructure.mjs check` lists any old paths left in your
changes.

Tried on two open PRs, in a throwaway worktree, pushing nothing:

| PR   | Files it changes | Step 1 conflicts (not the move's) | Step 5 conflicts | Its diff against main after |
| ---- | ---------------- | --------------------------------- | ---------------- | --------------------------- |
| #538 | 19               | 1                                 | 0                | the same 19 files           |
| #646 | 39               | 8                                 | 0                | the same 39 files           |

Without step 4, a plain `git merge origin/main` after step 3 gave #538 25 conflicts, all in files
the move and the hand edits touched.

## As built

Where the build differs from the design above, or adds to it:

- **An extra commit.** Commit 4 (hand edits) was not in the plan. The tools that read a git ref
  (`generator-diff`, the history and baseline builders, `tutors-at`, `release-changelog`,
  `changelog-hint`, `release-quality`, `mutation-pr`, `migrations`, `release-harness`) must read a
  release from before the move and a commit after it. `tools/scripts/lib/layout.mjs` tells them
  which layout a ref has, and `tests/conformance/two-layouts.test.ts` checks the release changelog
  and the CHANGELOG hint give the same answers for both. A text rewrite cannot write that code.
- **Walkers.** Checks that walked `apps/` and `packages/svelte/` now walk `src/`. The CLI now sits
  in `src/apps` but is a Node package, so checks meant for the web apps skip it, and the layer rules
  keep it in the foundation layer.
- **Left as they were:** Supabase `.sql` migrations and contracts (a merged migration is never
  edited, not even a comment), `docs/guides/evolution/tutors-revolution.md` (a history),
  the `tests/fixtures/tutors-json-history` data, and the generated `docs/knowledge-graph`.
- **`operate/supabase/migrations/README.md`** has its links rewritten. `pnpm check:migrations
--base 378ff0d7` therefore reports it as an edited merged file. That job runs only on pushes and
  `release/*` branches, whose base will be after the move.
- **Fixture repositories** inside `tests/suite-health/fixtures` and the `ears-audit` fixture move
  with the layout, so the checks they test see the real shape.
- **dependency-cruiser runs over `src` only.** `tools/jsr-forward` (three forwarding modules) is no
  longer cruised: 4 fewer modules and 3 fewer dependencies than on `main`. No rule applied to them.
- **EARS Rules.** The rewrite changes the paths named in 29 Rules. Their meaning is unchanged, but
  the next release's claims draft will list them as changed.
- **`format:check`** is already red on `main` (521 files) and is not a CI gate. This PR leaves it
  where it was: new files are formatted, and two lines the shorter paths unwrapped are reformatted.
- **Root entries** are 34, not 33: `.git-blame-ignore-revs` is new.
- **All 10 configs** moved to `tools/config` and work from there. Vitest configs set `root`, the
  Playwright e2e-stack config resolves its `testDir` from its own folder, and the scripts and
  workflows name the new paths.

## Not in this PR

Merging packages, renaming packages, fixing the three boundary exceptions, deleting the JSR
forwarders, or moving `release/`. Each is easier to review once the map is in place.
