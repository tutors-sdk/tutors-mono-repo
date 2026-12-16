# Releases: from main to production with release-please

This is the design for semver releases cut by [release-please](https://github.com/googleapis/release-please), and for a shorter path from `main` to production. It replaces PR #472, which versioned the apps and the JSR libraries with one release pull request each; since #641 the course tools publish to npm, not JSR, so only the apps' half of #472 still applies.

The first part is implemented and switched off: nothing changes until the repository variable `RELEASE_PLEASE` is `true` ([What to set up](#what-to-set-up)). Until then releases follow [release/SOP.md](../release/SOP.md) and [Release-Strategy.md](guides/Release-Strategy.md) exactly as before, and that path keeps working after the switch, as the [rollback](#rollout-and-rollback).

## The path today

From "main has what we want to ship" to "production runs it", for 18.0.0. Steps 11 and 12 of the SOP, the 24-hour watch window and closing the release, come after production and do not change.

| # | Step | Who | How | Time | What goes wrong |
| --- | --- | --- | --- | --- | --- |
| 1 | Decide the version from the merged PRs | Captain | by hand | 10 min | A breaking change read as a minor |
| 2 | Cut `release/X.Y.Z` from main | Captain | by hand | 2 min | |
| 3 | Bump `package.json` in the root and the five apps | Captain | by hand | 5 min | Branch name and `package.json` disagree: every push is "not a candidate", with only a notice |
| 4 | Turn each section's `### Unreleased` into `### vX.Y.Z (YYYY-MM)`, curating from `pnpm release:changelog` | Captain, contributors | by hand | 20 min | Missing heading: `check:migrations` refuses the next contract step; the harness's `changes` finds no section |
| 5 | Write `release/claims.yaml` | Contributors | by hand (#680 drafts it from the forecast) | 20 min | 18.0.0 was cut with `claims: []`: 250 unclaimed differences |
| 6 | Push the branch: tag `vX.Y.Z-rc.N`, build and publish the images, the rc prerelease with `rules.json` and the changelog draft, the assets, the harness dispatch, the verdict hand-off | `release-dispatch.yml` | automatic | 60 to 75 min | |
| 7 | Open the release PR, so the verdict has somewhere to go | Captain | by hand | 2 min | Pushed before the PR: no verdict comment until re-run |
| 8 | Confirm a clean A/A | Captain | by hand | 0 to 30 min | |
| 9 | Release mode, rehearsals, changes and confidence (`pnpm release:candidate`) | Captain | by hand | 45 min | |
| 10 | Reviewer's glance | Reviewer | by hand | 15 min | |
| 11 | Go / no-go, `gate.md` on the PR | Captain | by hand | 10 min | |
| 12 | Each hardening fix: fix on the branch, and again on main | Contributors | by hand, twice per fix | per fix | The fix never reaches main |
| 13 | Check the trees, tag `vX.Y.Z`, push the tag | Captain | by hand | 5 min | 17.1.0 was deployed with no tag (3 Nov), so the harness judged the wrong release; a commit between the rc and the tag rebuilds the images (REBUILT, unjudged) |
| 14 | Promote the rc images to `X.Y.Z`, open the pin PR (which merges the tag into main) | `image-build.yml`, `deploy-pin-pr.yml` | automatic | 15 min | A merge conflict: no pin PR. 17.0.0's pin was never made |
| 15 | Create the GitHub Release from the tag, with notes | Captain | by hand | 10 min | Forgotten: no static reader, no `tutors` binaries, no npm publish, Studio not told |
| 16 | Attach the assets, publish `tutors` to npm | `release-assets.yml`, `npm-publish.yml` | automatic | 20 min | |
| 17 | Approve the `npm` environment | Maintainer | by hand | 1 min | |
| 18 | Merge the pin PR: the deploy | Maintainer | by hand | 1 min | |
| 19 | Roll out the overlays; deploy Netlify from the tag's commit | Operator | by hand, twice | 15 min | Netlify from the wrong commit ("Production is not the pin") |
| 20 | Approve `deploy.yml`'s announce | Maintainer | by hand | 1 min | |

**Today: 20 steps, 17 manual actions (step 19 counts twice) plus two per hardening fix, and four automated stages.** Active time about three hours, about one of it in steps 1 to 4, 7, 13 and 15, which are bookkeeping.

## The proposed path

Conventional commits on main; release-please keeps one release PR with the next version and its notes; the head of that PR is the release candidate the harness judges; merging it tags `vX.Y.Z`, creates the GitHub release, promotes the judged images, attaches the assets, publishes to npm and opens the pin PR.

| # | Step | Who | How | Status |
| --- | --- | --- | --- | --- |
| 1 | Each PR: a Conventional Commit title (`pr-title.yml`), its CHANGELOG line under `### Unreleased`, its claim in `release/claims.yaml`, all on main | Contributors | in the PR, as today | kept; title check new |
| 2 | Keep the release PR: version from the commits since the last release, bumps in the root and five apps' `package.json`, release notes | `release-please.yml` | automatic, on every push to main | replaces 1, 2, 3, 7 |
| 3 | Stamp `CHANGELOG.md` on the release PR: `### vX.Y.Z (YYYY-MM)` under each section's `### Unreleased` | `release-please.yml` | automatic | replaces 4 |
| 4 | Make sure the claims are complete: merge the claims PR (#680) or a hand-written one | Captain | by hand | kept (5) |
| 5 | Cut the candidate from the release PR: Run workflow on `release-please--branches--main` | Captain | one click; none with `RELEASE_PR_AUTO_CANDIDATE` | kept (part of 6) |
| 6 | rc tag, images, rc prerelease, assets, harness, verdict on the release PR, a "Release candidate" status on its head | `release-dispatch.yml` | automatic | kept (6) |
| 7 | A/A, release mode, glance, go / no-go | Captain, Reviewer | by hand | kept (8 to 11) |
| 8 | Each hardening fix: one PR to main; release-please moves the release PR; cut the candidate again | Contributors | by hand, once per fix | replaces 12 |
| 9 | Merge the release PR | Maintainer | one click, with the head's "Release candidate" status green | replaces 13 and 15 |
| 10 | Tag `vX.Y.Z` on the merge commit, create the GitHub release with the notes | `release-please.yml` | automatic | replaces 13, 15 |
| 11 | Promote the judged images (`require_promotion`), open the pin PR; then the assets and npm | `release-please.yml` starts `image-build.yml`, `release-assets.yml`, `npm-publish.yml` | automatic | kept (14, 16) |
| 12 | Approve npm, merge the pin PR, roll out and Netlify, approve the announce | Maintainer, Operator | by hand | kept (17 to 20) |

**Proposed: 12 steps, 12 manual actions counted the same way (claims, cut the candidate, the four of step 7, the merge, the five of step 12; 11 with automatic candidates) plus one per hardening fix, and five automated stages.** Seven manual actions go: deciding the version, the branch, the version bump, the heading rename, opening the release PR, the tree check and hand-made tag, and the hand-made GitHub release; two arrive, cutting the candidate and merging the release PR. The second half of every hardening fix goes too. What is left by hand is judgement (claims, A/A, the glance, go / no-go), one merge, and the deploy, which this design deliberately keeps a person's act.

The tag can no longer be forgotten (17.0.0, 17.1.0), the GitHub release can no longer be forgotten, and a commit cannot slip between the candidate and the tag: the release PR's head is the candidate, and `require_promotion` refuses to publish images the harness never judged.

### What each workflow becomes

| Workflow or script | Becomes |
| --- | --- |
| `release-please.yml` | **new**: steps 2, 3, 10 and 11 |
| `pr-title.yml`, `pnpm check:pr-title` | **new**: the title check (Rule 0906) |
| `release-dispatch.yml` | **kept**, and also runs on the release PR's branch (by hand, or on every push with `RELEASE_PR_AUTO_CANDIDATE`); there the version is `package.json`'s and the head waits for the CHANGELOG stamp (Rule 0908). Marks the tagged head with a "Release candidate" status |
| `release-harness-report.yml` | **kept** unchanged: it finds the open PR whose head is the candidate's branch, which is now the release PR |
| `image-build.yml` | **kept**; a final release is started on its tag with `require_promotion=true`. The `rc/**` branch trigger is **removed** (no `rc/` branch since `rc/16.2.0`) |
| `deploy-pin-pr.yml`, `deploy.yml` | **kept**; the tag is already on main, so the pin PR only pins. Its title is now a Conventional Commit, `deploy: pin production to X.Y.Z` |
| `release-assets.yml` (with #704's provenance), `static-reader-release.yml`, `tutors-cli-release.yml`, `npm-publish.yml` | **kept**, started by `release-please.yml` through `workflow_dispatch`; their `release: published` triggers stay for a hand-made release |
| `release-claims.yml` | **kept**, and runs on every PR to main instead of release PRs only: claims and migrations now land on main, and the release PR, rewritten from main, adds none to compare |
| `changelog-hint.yml` | **kept**; skips the release PR |
| `rc-validation.yml` | **removed**: it ran on `rc/**` pushes only, one gate could not pass as written, and the rest is `ci.yml`, which runs on the release PR like any other |
| `release-testing.yml` | **kept**, by hand only; wiring it to the release PR is a follow-up once it has passed a run |
| `pnpm release:candidate`, `pnpm release:harness` | **kept**: they read the version from `package.json`, so they run from a checkout of the release PR's branch |
| `pnpm release:changelog` | **kept** for the rc prerelease's notes and `rules.json --since`; it now leaves the release PR's own commits out (Rule 0911) |
| `pnpm release:changelog:stamp` | **new**: step 3 (Rule 0907) |
| `pnpm deploy:pin`, `release:rules`, `release:claims:draft`, `check:migrations`, `check:release-claims` | unchanged |

## Decisions

### One version for the product

`vX.Y.Z` names the four images, the static reader, `tutors-release.json`, the GitHub release, the CHANGELOG headings, `release/deployed.json` and the harness's production tag, as today. Per-app versions were considered and rejected: the harness judges the four images as one candidate, `pnpm check:deploy-pins` fails when the overlays name different releases, and the release record, the claims and the migrations are per release, not per app. Separate versions would multiply release PRs, harness runs and pins with no consumer that needs them.

The one exception is the `tutors` npm package. It is **not** versioned with the product: `npm-publish.yml` publishes the version in `src/apps/cli/npm/tutors/package.json` (5.4.0 today), and courses run `npx --yes tutors@5`, so moving it to 18 would break every pinned course. It stays on its own semver line, bumped by hand in the PR that changes it, and a product release publishes it when npm lacks that version, as today. Letting release-please bump it as a second component of the same release PR is a follow-up; it is not done here because the program bundles `src/course/*`, so the commits that change it are not the ones under its path.

### Release candidates: tags stay, branches go

The rc branches are gone: `release/X.Y.Z` is replaced by the release PR's branch, and `rc/**` was last used for 16.2.0. The rc tags and their prereleases stay, because the harness names a candidate by its tag, the images are published as `X.Y.Z-rc.N`, promotion needs an rc whose git tree is the final tag's, and `rules_url` lives on the rc prerelease. The "pre-release from the release PR" is exactly that: `vX.Y.Z-rc.N`, cut from the release PR's head, with the harness's A/B checks and the claims gate unchanged.

Candidates are cut on demand by default. release-please rewrites its branch on every merge to main, and an automatic candidate per merge is four image builds, the assets and a 45-minute harness run each time. `RELEASE_PR_AUTO_CANDIDATE=true` turns that on for a team that wants it.

### The changelog

There are two, and they stay apart:

- **The release notes**, written by release-please from the commit subjects into the release PR's body and the GitHub release: Features (`feat`), Fixes (`fix`, `perf`), Reverts, Security, and Breaking Changes for any `!` or `BREAKING CHANGE:` footer. Every other type is left out. The subjects keep their artefact hints and PR numbers, `fix(reader): keep notebook pictures when the code style changes (dom) (#651)`.
- **`CHANGELOG.md`**, curated per product section, which `check:migrations`, the claims (`reason: "CHANGELOG 18.1.0: ..."`) and the harness's `changes` read by its `### vX.Y.Z` headings. release-please does not write it (`skip-changelog`): it would put a version-first block above the per-app sections. Contributors write their line under `### Unreleased` in their PR, as they mostly do already, and `release-please.yml` stamps the version heading on the release PR, so the tag carries it and main has it the moment the release merges (today main only gets it with the pin PR).

`!` after the type or scope, or a `BREAKING CHANGE:` footer, makes a major. `pnpm release:changelog` still drafts the rc prerelease's notes with the Rules each PR moved.

### Squash merges

release-please reads the commits on main. With merge commits it also reads every commit of every branch: 29 of main's last 200 commits are not Conventional Commits, and the dry run of this branch lists most merged PRs twice, once for the merge (by its PR title) and once for the branch commit with the same subject. Squash merges with the PR title as the subject make the checked title the one commit release-please reads. See [What to set up](#what-to-set-up).

## What changes for people

**Contributors.** The PR title is a Conventional Commit: `type(scope)!: subject (hints)`, type one of `feat fix perf revert security refactor docs test build ci chore style deps release deploy`, `!` for a breaking change. `pr-title.yml` fails any other title and says why; edit the title and it re-runs. Write the CHANGELOG line under your section's `### Unreleased` and the claim in `release/claims.yaml` in the same PR, on main. Never push to `release-please--branches--main`: release-please rewrites it.

**Maintainers.** Watch the release PR fill up. When it should ship: merge the claims PR, run `release-dispatch.yml` on `release-please--branches--main`, and work SOP steps 2 and 5 to 9 against the candidate. Merge the release PR when its head carries a green "Release candidate" status and the verdict is a go. Then approve npm if asked, merge the pin PR, roll out and deploy Netlify, approve the announce.

**A hotfix.** A `fix` PR to main makes the release PR a patch; cut a candidate and merge. When main holds features that must not ship yet, cut the patch the old way, from a `release/X.Y.Z` branch off the production tag, and then put that version in `.github/release-please/manifest.json` in a PR, so release-please counts from it.

## Rollout and rollback

1. **Merge this PR.** With `RELEASE_PLEASE` unset nothing new runs except `pr-title.yml`, which is not a required check, and `release-claims.yml` on every PR.
2. **Set up** the release app and the merge settings below, then set `RELEASE_PLEASE=true`.
3. **The first release PR** appears on the next push to main. Its window starts at #671's squash (`last-release-sha` in the config), because the `v18.0.0` tag's commit is not on main: #671 was squash-merged. A dry run of release-please 17.12.0 (the library in the pinned action, v5.0.2) against this branch, with no writes, proposes `chore(release): 18.1.0` on `release-please--branches--<branch>`: 85 commits since #671, five features and no breaking change, bumping the root and the five apps' `package.json` and the manifest. Its notes list most PRs twice until merges are squashed. Check its version, notes, the six `package.json` bumps and the stamped `CHANGELOG.md`.
4. **Cut the candidate** (Run workflow), work the SOP, and merge. Watch `release-please.yml`: the tag, the release, the promotion, the pin PR, the assets and npm.
5. After the first release, `last-release-sha` can go: release-please stops at the newest release first. Rewrite `release/SOP.md` and the branching sections of Release-Strategy.md for the new path, and retire `release/X.Y.Z` after two releases.

**Rollback.** Set `RELEASE_PLEASE` to anything but `true`: nothing tags or opens a PR. Close the release PR and delete its branch. Cut a `release/X.Y.Z` branch as before; `release-dispatch.yml`'s `release/**` path and the SOP are untouched. If a hand-made release follows a release-please one, put its version in the manifest.

### When the images are not promoted

The release is tagged and published, but `require_promotion` found no `vX.Y.Z-rc.N` with this tag's tree (main moved between the candidate and the merge, or the PR was merged without a candidate), so no image was pushed, no pin PR opened, and npm and the assets were not started. Production is unchanged. Either ship the next patch through a candidate (the safe choice), or rebuild the images unjudged with `gh workflow run image-build.yml --ref vX.Y.Z`, then start `release-assets.yml` and `npm-publish.yml` with the tag, and record the deviation.

## Risks

| Risk | Mitigation |
| --- | --- |
| No release app: the release PR and its stamp are pushed with `GITHUB_TOKEN`, so its CI and candidates do not start, and "CI success" never reports | A warning on every run; push an empty commit or re-run CI, Run workflow for the candidate. Set up the app |
| Main moves between the candidate and the merge | The new head has no "Release candidate" status; `require_promotion` stops the images and everything after them |
| A title release-please cannot read leaves a change out of the version | `pr-title.yml`, squash merges |
| A hand-made release next to release-please | Put its version in the manifest |
| The harness counts the release PR's squash as a PR in its readiness size (it treats `release/*` merges as bookkeeping) | Small; a harness change to treat `release-please--` the same |
| Immutable releases (#703, #704) need draft, attach, publish | release-please's `draft` option; a follow-up |

## What to set up

| What | Where | Value |
| --- | --- | --- |
| A release GitHub App | `tutors-sdk` organisation, Settings, GitHub Apps | Repository permissions Contents, Pull requests and Issues read and write; installed on this repository only. Its token pushes the release PR and the stamp, so their CI and candidates start by themselves. `deploy-pin-pr.yml` and #680 already read the same two settings |
| `RELEASE_APP_CLIENT_ID` (variable), `RELEASE_APP_PRIVATE_KEY` (secret) | this repository, Actions | The app's Client ID and private key. Neither is set today |
| Merge settings | the "Protect main" ruleset: allowed merge methods; Settings, General, Pull Requests | Squash only, default commit message "Pull request title" (`squash_merge_commit_title: PR_TITLE`, message blank or the PR body) |
| `RELEASE_PLEASE` (variable) | this repository, Actions | `true` to start |
| `RELEASE_PR_AUTO_CANDIDATE` (variable) | this repository, Actions | Optional, `true` for a candidate on every release PR update |
| Required check | the "Protect main" ruleset | Add "The title is a Conventional Commit" once titles have settled |
| Default workflow permissions | Settings, Actions, General | Read (today write); every workflow here asks for what it needs |

## Follow-ups

- Rewrite `release/SOP.md` and Release-Strategy.md's branching, release cut and final release sections for this path after its first release; retire `release/X.Y.Z`.
- Run `release-testing.yml` on the release PR once it has passed by hand.
- Draft releases (attach, then publish) for immutable releases.
- The `tutors` npm package as a release-please component.
- The harness: treat `release-please--branches--main` merges as bookkeeping; start the Main to RC forecast from the release PR's head.
- Remove `last-release-sha` after the first release.
