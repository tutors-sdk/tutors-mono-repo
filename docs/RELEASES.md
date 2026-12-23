# Releases: from main to production

How a Tutors release is made. There are two routes, and one repository variable, `RELEASE_PLEASE`, chooses between them.

| Route                                           | When                                                                                                | Who decides the version, tags and publishes                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [**release-please**](#the-release-please-route) | `RELEASE_PLEASE` is `true`: how every release and hotfix is made, since 18.1.0 (21 December 2026)   | [release-please](https://github.com/googleapis/release-please) and the workflows it starts |
| [**Manual**](#the-manual-route)                 | `RELEASE_PLEASE` is anything else: the fallback, when release-please itself cannot make the release | The Captain, by hand, from a `release/X.Y.Z` branch                                        |

Never mix them: while the switch is on, `release-dispatch.yml` refuses a candidate from a hand-made `release/X.Y.Z` branch (Rule 0927). When one automated step fails, stay on the release-please route and [finish that step by hand](#when-a-step-fails); that is not a reason to switch.

The images, the release candidate, the release harness and the deploy pin are the same on both routes. [release/SOP.md](../release/SOP.md) is the checklist to keep open on release day: roles, owners and what stops the line. [Release-Strategy.md](guides/Release-Strategy.md) holds the policy (branches, semver, cadence) and the reference for the harness, image promotion and the deploy.

## The release-please route

Conventional Commits land on main; release-please keeps one release pull request with the next version and its notes; the head of that pull request is the release candidate the harness judges; merging it tags `vX.Y.Z` and starts everything up to the deploy pull request.

```text
fix: / feat: pull requests ──► main ──► release pull request ──► candidate vX.Y.Z-rc.N ──► harness verdict
                                ▲        (rewritten on every       (one click)               │
                                │         push to main)                                      ▼
                                └──────── a fix goes back to main ◄──── FAIL      "Release gate" green
                                                                                             │ merge (one click)
                                                                                             ▼
        deploy ◄── merge the pin pull request ◄── images promoted, assets, npm ◄── tag vX.Y.Z + GitHub release
```

### What people do

1. **Contributors: put everything in the pull request to main.** Its title is a Conventional Commit, `type(scope)!: subject (hints)`: `feat` makes a minor release, `fix`, `perf`, `revert` and `security` a patch, `!` a major, and any other type ships with the next release without making one. Its CHANGELOG line goes under the section's `### Unreleased`, and its claim, when it changes something observable, in `release/claims.yaml`. [CONTRIBUTING.md](../CONTRIBUTING.md#pull-request-titles) has the details. Never push to `release-please--branches--main--components--tutors`: release-please rewrites it.
2. **Captain: open the release pull request**, titled `chore(release): X.Y.Z`. Check the version and the notes. A wrong version means a wrong title on main, not something to edit there.
3. **Captain: read the claims comment** on it. Each cause listed as still needing a person gets a claim or a fix, by pull request to main.
4. **Captain: cut the candidate** when main holds what should ship: Actions, Release Candidate Dispatch, Run workflow on `release-please--branches--main--components--tutors`, or

   ```bash
   gh workflow run release-dispatch.yml --ref release-please--branches--main--components--tutors
   ```

   Hold merges to main from here until step 6: each one rewrites the release pull request, and the new head needs a new candidate.

5. **Captain and Reviewer: judge it.** The harness's verdict arrives as a comment and as the "Release gate" status. Work SOP steps 2 and 5 to 9 (A/A, confidence, the reviewer's glance, go / no-go) against the candidate. On a FAIL, fix or claim on main and go back to step 3.
6. **Maintainer: merge the release pull request.** It needs an approving review, green CI and a green "Release gate". A green "Release candidate" status is not enough: it says only that a candidate was cut.
7. **Maintainer: approve the `npm` environment** when `npm-publish.yml` waits for it.
8. **Maintainer and Operator: deploy.** Merge the `deploy: pin production to X.Y.Z` pull request, roll out the overlays, deploy Netlify from the commit `vX.Y.Z` names (its `release/X.Y.Z` branch), then approve `deploy.yml`'s announce in the `production` environment. Merging the release pull request changes nothing in production; this step does.
9. **Captain: watch for 24 hours and close the release** (SOP steps 11 and 12).

### What the automation does

| When                                              | Workflow                                                                                                                        | What it does                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every pull request to main                        | `pr-title.yml`, `changelog-entry.yml`, `changelog-hint.yml`, `tutors-cli-version.yml`, `release-claims.yml`, `release-gate.yml` | Check the title (Rule 0906), the CHANGELOG line (Rule 0923), the hints, the `tutors` program's version (Rules 0932-0935), the claims and the migrations. "Release gate" passes at once on every pull request but the release one (Rule 0924)                                                                             |
| Every push to main                                | `release-please.yml`: `pull-request`, `claims`, `stamp`                                                                         | Opens or rewrites the release pull request: the version in the root and five apps' `package.json` and in `.github/release-please/manifest.json`, and the notes; then applies the forecast's [claims](#the-claims); then stamps `CHANGELOG.md` with `### vX.Y.Z (YYYY-MM)` (Rule 0907)                                    |
| 06:23 and 17:23 UTC, or Run workflow              | `release-please.yml`: `claims` only                                                                                             | Applies the newest Main to RC forecast's claims to the open release pull request and updates its comment                                                                                                                                                                                                                 |
| Run workflow on the release pull request's branch | `release-dispatch.yml`                                                                                                          | Tags the head `vX.Y.Z-rc.N`, builds, scans, signs and publishes the four images, makes the rc prerelease with its assets, `rules.json` and changelog draft, and asks the harness to judge it. Sets "Release candidate", and "Release gate" to pending                                                                    |
| After the dispatch                                | `release-harness-report.yml`                                                                                                    | Waits for the harness, posts the verdict on the release pull request and sets the head's "Release gate" from it (Rule 0925)                                                                                                                                                                                              |
| The release pull request is merged                | `release-please.yml`: `release`                                                                                                 | Tags `vX.Y.Z` on the merge commit and publishes the GitHub release with the notes                                                                                                                                                                                                                                        |
| Then                                              | `release-please.yml`: `publish`                                                                                                 | Checks the merged head's "Release gate" again (Rule 0926); starts `image-build.yml` with `require_promotion`, which promotes the judged images and opens the pin pull request (`deploy-pin-pr.yml`); starts `release-assets.yml` (static reader, `tutors` binaries, `tutors-release.json`, Studio) and `npm-publish.yml` |
| Then                                              | `release-please.yml`: `snapshot`                                                                                                | Creates the read-only [`release/X.Y.Z`](#netlify-snapshot-branches) branch at the tag's commit (Rule 0928)                                                                                                                                                                                                               |
| The pin pull request is merged                    | `deploy.yml`                                                                                                                    | Verifies the pins and, once approved, tells the harness what production runs                                                                                                                                                                                                                                             |

18.1.0 was the first release on this route. On 21 December 2026 the Captain cut `v18.1.0-rc.2` at 12:02 UTC, the gate went green at 12:45, the release pull request was merged at 12:58, and by 13:03 the images were promoted and the pin pull request was open.

### Hotfixes

A hotfix takes the same path: a `fix:` pull request to main with its CHANGELOG line and claim makes the release pull request a patch (or joins the release it already prepares), a candidate is cut, the harness judges it, and the merge ships it. So does a hardening fix found while judging a candidate. There is no hand-made tag and no hand-pushed `release/X.Y.Z` branch while the switch is on (Rule 0927).

A hand-made release would skip the release gate, and release-please would not know its version, for exactly the release that is most hurried. When main holds work that must not ship yet, hold that work back (revert it, or keep it behind its flag) in a pull request to main, then release.

### When a step fails

Look first at the run's summary: every workflow here says what it did and what to do next. Re-running the failed job is the first thing to try. Each of these commands finishes one step by hand without leaving the route:

| What you see                                                                                      | Why                                                                                                                                                                    | What to do                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| "Release gate" is pending again after it was green                                                | Something merged to main, or a claims commit made a new head                                                                                                           | Cut a candidate of the new head (step 4)                                                                                      |
| The images are published but no verdict was posted, or the gate says the harness had not finished | `release-harness-report.yml` stops waiting after 45 minutes, or could not read the run                                                                                 | Re-run `release-harness-report.yml` once the harness has finished                                                             |
| The claims comment says it waits for the next forecast                                            | main's `release/claims.yaml` changed after the forecast judged it                                                                                                      | Wait for the next forecast, then Run workflow on `release-please.yml`                                                         |
| The release pull request has no CI, and its run warns "Using GITHUB_TOKEN"                        | The release app's token could not be minted                                                                                                                            | Check the app's two settings ([What to set up](#what-to-set-up)) and re-run `release-please.yml`'s jobs                       |
| The merge made no tag                                                                             | `release-please.yml`'s `release` job failed                                                                                                                            | Re-run that job. Do not tag by hand: the jobs after it take the tag from it                                                   |
| The tag exists but nothing was promoted                                                           | The gate had not passed, or the candidate's tree is not the tag's                                                                                                      | [When the images are not promoted](#when-the-images-are-not-promoted)                                                         |
| No pin pull request                                                                               | `deploy-pin-pr.yml` failed, and its summary says why                                                                                                                   | `gh workflow run deploy-pin-pr.yml -f version=X.Y.Z`                                                                          |
| The release lacks its assets                                                                      | `release-assets.yml` failed                                                                                                                                            | `gh workflow run release-assets.yml -f tag=vX.Y.Z`                                                                            |
| `npm-publish.yml` is red                                                                          | It publishes, then installs the package back from npm, and npm can take longer to serve a version than it waits. 18.1.0's run failed so, with `tutors` 5.5.0 published | `npm view tutors versions`. If the version is there, nothing is owed; if not, `gh workflow run npm-publish.yml -f tag=vX.Y.Z` |
| The `snapshot` job is red and there is no `release/X.Y.Z`                                         | On 18.1.0 it mistook a missing branch for one at the wrong commit ([#743](https://github.com/tutors-sdk/tutors-mono-repo/issues/743))                                  | `git fetch origin --tags && git push origin "vX.Y.Z^{commit}:refs/heads/release/X.Y.Z"`                                       |
| The harness still names the previous release as production                                        | `deploy.yml`'s announce was not approved, or failed                                                                                                                    | Approve it, or `gh workflow run deploy.yml`                                                                                   |

#### When the images are not promoted

The release is tagged and published, but the `publish` job found no passed "Release gate" on the merged head (the ruleset was bypassed), or `require_promotion` found no `vX.Y.Z-rc.N` with this tag's tree (main moved between the candidate and the merge). No image was pushed, no pin pull request opened, and npm and the assets were not started. Production is unchanged. Either ship the next patch through a candidate (the safe choice), or rebuild the images unjudged with `gh workflow run image-build.yml --ref vX.Y.Z`, then start `release-assets.yml` and `npm-publish.yml` with the tag, and record the deviation.

## How the automation works

### The release gate

Merging the release pull request requires a release candidate of its exact head that passed the harness. It is the final gate before production: after the merge, everything up to the pin pull request is automatic.

The gate is a commit status, **"Release gate"**, made a required check in the "Protect main" ruleset:

| Where                                          | Set by                                     | State                                                                                                                                                                                                                                                                              |
| ---------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The release PR's head, on every push           | `release-gate.yml` (`pull_request_target`) | `pending`, "No release candidate of this commit has passed the release harness yet", unless the head already has a gate                                                                                                                                                            |
| The same head, when a candidate is cut from it | `release-dispatch.yml`                     | `pending`, "vX.Y.Z-rc.N: waiting for the release harness"                                                                                                                                                                                                                          |
| The same head, when the verdict is read        | `release-harness-report.yml`               | `success` only when the verdict's exit code is 0 (PASS, WARN (advisory), FAIL (overridden)), and only when `vX.Y.Z-rc.N` still names this commit; `failure` for FAIL or COULD NOT JUDGE; `error` when no verdict was read; `pending` if the harness had not finished in 45 minutes |
| Every other PR to main                         | `release-gate.yml`                         | `success`, "Not a release pull request", unless the head already has a gate                                                                                                                                                                                                        |

A status belongs to one commit, not to a pull request. Every push to the release PR (release-please's rewrite after a merge to main, the CHANGELOG stamp) makes a new head with no gate, and a required status that has not been reported blocks the merge like a pending one, so the merge waits until a candidate of that very head has passed. A candidate of an earlier head proves nothing about the new one.

Why a status and not a job: the verdict arrives up to an hour after the push, from a workflow started by hand or by the dispatch, so no job of the pull request's own run could wait for it. Why `pull_request_target` for the other pull requests: a fork's `pull_request` token cannot write a status, and the gate must not block a fork's pull request. That workflow checks nothing out, runs no code from the pull request and reads only the head's commit, branch and repository, through `env`; its token can write statuses and nothing else.

**Defence in depth.** `release-please.yml`'s `publish` job checks the merged release PR's head again before it promotes anything: it needs a "Release gate" success set by GitHub Actions whose description says the candidate passed the release harness (Rule 0926). A merge that bypassed the ruleset is still tagged, but nothing is promoted, attached or published, and production does not change. Behind that, `require_promotion` refuses images that were not built for a `vX.Y.Z-rc.N` whose git tree is the tag's; it does not read the verdict itself, which is why the gate is checked first.

[The manual route](#the-manual-route) is not gated here: there the Captain's go / no-go is the gate.

### Release candidates

A candidate is a tag, `vX.Y.Z-rc.N`, on the release pull request's head, with a prerelease and four images named for it. The harness names a candidate by its tag, promotion needs an rc whose git tree is the final tag's, and `rules_url` lives on the rc prerelease.

Candidates are cut on demand. release-please rewrites its branch on every merge to main, and an automatic candidate per merge would be four image builds, the assets and a harness run each time; `RELEASE_PR_AUTO_CANDIDATE=true` turns that on for a team that wants it. The version is `package.json`'s, and `release-dispatch.yml` waits for the CHANGELOG stamp before it cuts one (Rule 0908).

### The claims

The claims are applied to the release pull request, not proposed in a pull request of their own. Every night the release harness judges main as if it were cut today (Main to RC) and keeps beside the forecast the claims it proposes: `release/claims.yaml` with a claim for each cause a PR explains, declared in its CHANGELOG line or traced to its code, and the claims production already ships taken out. `release-please.yml`'s `claims` job reads the newest forecast (`pnpm release:claims:proposal`, Rules 0841-0844) and writes the proposed file to `release/claims.yaml` on `release-please--branches--main--components--tutors` through the contents API.

- **When.** After every rewrite of the release PR (release-please resets its branch from main on each merge, which drops the claims applied before), at 06:23 and 17:23 UTC after the forecasts, and by hand (Run workflow); on the schedule and by hand only the claims job runs, and only when the release PR is open. It shares the workflow's concurrency group, so it takes turns with the rewrites.
- **Against main.** The plan is made against main's `release/claims.yaml`, never the branch's, so applying it again changes nothing, and there is no commit when the branch already holds the proposed file.
- **Skips, with the reason in the run and the comment:** no proposal; no change; main's file has moved since the forecast judged it (its sha256 is not the proposal's `claimsSha256`: the comment says it waits for the next forecast, because applying the proposal would undo main's change); the proposed file fails `pnpm check:release-claims`.
- **One comment** on the release PR, found again by a hidden marker: the claims added and the PR each was traced to, the claims taken out, the causes that still need a person, and the forecast's link.
- **Order and candidates.** On a rewrite the claims are written before the CHANGELOG stamp, and `release-dispatch.yml` cuts a candidate only from a stamped head, so the claims commit is never a candidate of its own. A claims change on the schedule makes a new head: with the release app's token it starts CI and, under `RELEASE_PR_AUTO_CANDIDATE`, a candidate, as a rewrite does; either way the new head has no "Release gate" until a candidate of it passes. With `GITHUB_TOKEN` (no app) it starts nothing: re-run CI and cut the candidate again.

Causes no PR explains are never claimed by the bot. They need a claim written by hand, naming their Rule or CHANGELOG entry, in a pull request to main, like any other claim; the next rewrite and forecast carry it to the release PR. The review of the applied claims is the merge of the release PR, which the [release gate](#the-release-gate) protects: the harness judges the candidate with exactly these claims.

### The changelog

There are two, and they stay apart:

- **The release notes**, written by release-please from the commit subjects into the release PR's body and the GitHub release: shown open (Rule 0951): Added (`feat`), Fixed (`fix`), Security, Reverts, Changed (`perf`, `refactor`, `build`, `ci`, `chore`, `style`, `deps`, `release`, `deploy`), Documentation (`docs`), Testing (`test`), and Breaking Changes for any `!` or `BREAKING CHANGE:` footer. No type is left out. `separate-pull-requests` is true, so the branch carries the component, `release-please--branches--main--components--tutors`: with it false release-please wraps the notes in `<details>` and, reading the merged pull request back, finds no component on the branch and tags nothing (#734). The subjects keep their artefact hints and PR numbers, `fix(reader): keep notebook pictures when the code style changes (dom) (#651)`.
- **`CHANGELOG.md`**, curated per product section, which `check:migrations`, the claims (`reason: "CHANGELOG 18.1.0: ..."`) and the harness's `changes` read by its `### vX.Y.Z` headings. release-please does not write it (`skip-changelog`): it would put a version-first block above the per-app sections. Every pull request to main writes its own line under its section's `### Unreleased` in the same PR (`changelog-entry.yml` fails a PR that adds none, Rule 0923, with the release PR, `release/`, Dependabot and the deploy pin PR exempt by head branch), and `release-please.yml` stamps the version heading on the release PR, so the tag carries it and main has it the moment the release merges.

`!` after the type or scope, or a `BREAKING CHANGE:` footer, makes a major. `pnpm release:changelog` still drafts the rc prerelease's notes with the Rules each PR moved.

### One version for the product

`vX.Y.Z` names the four images, the static reader, `tutors-release.json`, the GitHub release, the CHANGELOG headings, `release/deployed.json` and the harness's production tag. Per-app versions were considered and rejected: the harness judges the four images as one candidate, `pnpm check:deploy-pins` fails when the overlays name different releases, and the release record, the claims and the migrations are per release, not per app. Separate versions would multiply release PRs, harness runs and pins with no consumer that needs them.

The one exception is the `tutors` npm package. It is **not** versioned with the product: `npm-publish.yml` publishes the version in `src/apps/cli/npm/tutors/package.json`, and courses run `npx --yes tutors@5`, so moving it to 18 would break every pinned course. It stays on its own semver line, bumped by hand in the PR that changes it, and a product release publishes it when npm lacks that version ([The tutors program](#the-tutors-program)). Letting release-please bump it as a second component is [#735](https://github.com/tutors-sdk/tutors-mono-repo/issues/735).

### The tutors program

The `tutors` npm package keeps its own version line (5.x, `npx tutors@5`), and a change to what it ships must come with a version npm does not have, or a recorded, reviewer-approved exception. `npm-publish.yml` skips a version npm already has, so without this a change would ship in the release and never reach npm.

- **What counts.** esbuild's own input graph for the npm bundle (`bundleInputs` in `src/apps/cli/npm/tutors/build.mjs`, from its metafile): every file the bundle compiles in, from `src/apps/cli` and the Tutors libraries under `src/course` and elsewhere, intersected with the PR's diff; plus the package's `package.json` when anything but its version changes, since its dependencies are what npm installs beside the bundle. A file moved without a change is not a change. Computing the graph takes under a second after a filtered install of the program's packages; packing at base and at head and comparing the tarballs would need two installs, and the output is not byte-for-byte reproducible across esbuild versions. Not counted: `build.mjs` itself (its options change rarely, and a reviewer reads them).
- **When it passes.** Nothing shipped changed; or the version in `src/apps/cli/npm/tutors/package.json` (kept equal to `src/apps/cli/package.json`, which `tutors --version` prints) is above every version npm has, which also lets several PRs share one planned, unpublished version; or the PR carries the label **`tutors-cli: no publish`**. It fails when npm already has the version or the version is not above npm's latest (Rule 0932).
- **The exception is a label.** Adding a label needs triage or write access, so it is a reviewer's recorded decision, visible on the PR and in its timeline, and adding or removing it re-runs the check (Rule 0934). A line in the PR body or a file in the diff would be the author's own word.
- **npm unreachable.** The check fails with "npm could not be read" (exit 2), never a pass or a "changed" (Rule 0933).
- **On the release PR.** The `release` job diffs everything the bundle compiles in from the last release's tag (the version main's `.github/release-please/manifest.json` records) to the release PR's head, and fails a version npm already has. The deliberate skip is the same label, put on the release PR by a maintainer; release-please keeps a PR's labels when it rewrites it (Rule 0935). It is the last check before the release gate's merge. `npm-publish.yml`, its `npm` environment approval and trusted publishing are unchanged.

### Netlify snapshot branches

Every final release also gets a read-only branch, `release/X.Y.Z`, at the exact commit its `vX.Y.Z` tag names, so Netlify's branch selector can deploy each app on its own, switch back to a known release in an emergency, and run several versions side by side. `release/18.1.0` and `v18.1.0` resolve to the same commit even when main has moved on.

- **When.** `release-please.yml`'s `snapshot` job, after the `publish` job's release gate check and image promotion have both succeeded (its `promoted` output, written by the promotion step's last line). A candidate's `-rc.N` tag, a failed gate or a failed promotion makes no branch (Rules 0928, 0931).
- **Retries.** A branch already at the tag's commit is left as it is; a branch at any other commit fails the job, naming both commits, and is not moved (Rule 0929).
- **No second candidate.** The job creates the branch with `GITHUB_TOKEN`, and a ref created with `GITHUB_TOKEN` starts no workflow, so `release-dispatch.yml` does not run at all. In case someone else creates or pushes one (a person, the release app), `release-dispatch.yml` skips, with a notice and without a failure, any push to `release/X.Y.Z` whose head is the commit `vX.Y.Z` names, whether the switch is on or off (Rule 0930). Any other push to `release/*` is still refused while the switch is on (Rule 0927).
- **Read-only.** A ruleset on `refs/heads/release/*` ("Protect release snapshots", [What to set up](#what-to-set-up)) blocks updates, deletion and force pushes and leaves creation allowed, so the workflow's token can create the branch and nobody can move it without bypass. Fixes never go to a snapshot: they go through a `fix:` PR to main and the next release PR. Deploying a snapshot on Netlify stays a person's choice.
- **The manual route.** It pushes its own commits to `release/X.Y.Z`, which the ruleset blocks for anyone without bypass: [Switch over](#1-switch-over).

### Squash merges

release-please reads the commits on main. Every pull request is squash-merged with its title as the subject, so the title `pr-title.yml` checked is the one commit release-please reads; with merge commits it would also read every commit of every branch. A title it cannot read leaves the change out of the version and the notes.

### Workflows that serve both routes

`release-dispatch.yml`, `release-harness-report.yml`, `image-build.yml`, `deploy-pin-pr.yml`, `deploy.yml`, `release-assets.yml` (with `static-reader-release.yml` and `tutors-cli-release.yml`) and `npm-publish.yml` do the same work on both routes; only what starts them differs. release-please makes the tag and the GitHub release with `GITHUB_TOKEN`, which starts no workflow, so `release-please.yml` starts each one itself, once and in order. A hand-pushed tag and a hand-published release start them through their `push` and `release: published` triggers. `release-testing.yml` runs by hand only.

## The manual route

The Captain does by hand what `release-please.yml` does: choose the version, cut `release/X.Y.Z`, push the tag, publish the GitHub release. It is how every release up to 18.0.0 was made. Use it only when release-please cannot make the release at all: the action is broken, or its configuration cannot be repaired in time. A single failed step is not that ([When a step fails](#when-a-step-fails)), and neither is a hurry ([Hotfixes](#hotfixes)).

What it loses: the required "Release gate" does not guard it (`release-gate.yml` treats its pull request as not a release pull request), so the Captain's go / no-go is the only gate. Nor does a check compare the `tutors` program's version with npm: look at `npm view tutors version` yourself.

### 1. Switch over

1. Set the repository variable `RELEASE_PLEASE` to `false`. Nothing tags or rewrites a release pull request from then on, and `release-dispatch.yml` accepts `release/X.Y.Z` again.
2. Close the open release pull request and delete its branch.
3. Make sure you can push to `release/*`. The "Protect release snapshots" ruleset lets anyone with write access create such a branch but only repository admins and maintainers update one. Without that bypass, have an admin turn the ruleset off for this release and on again after it.
4. Record the switch and its reason as a deviation in the release pull request ([release/SOP.md](../release/SOP.md#deviations)).

### 2. Cut the release branch

1. Choose the version from what merged since the last release, by the same rules as the titles: a `!` is a major, a `feat` a minor, otherwise a patch.
2. Branch from main, and bump the version in the root `package.json`, the five apps that carry it (`src/apps/{reader,live,catalogue,time,validator}/package.json`) and `.github/release-please/manifest.json`. `tests/conformance/release-please.test.ts` fails when they disagree. The `tutors` program in `src/apps/cli` keeps [its own version](#the-tutors-program).
3. Stamp the changelog, and check it against the merged pull requests:

   ```bash
   git fetch origin --tags
   git switch -c release/X.Y.Z origin/main
   # bump the versions, then:
   pnpm release:changelog:stamp --version X.Y.Z
   pnpm release:changelog --from v<production> --to HEAD
   ```

4. Complete `release/claims.yaml`. The claims bot is off, so take the traced claims from the newest [Main to RC forecast](https://tutors-sdk.github.io/tutors-release-harness/) or start from `pnpm release:claims:draft`, then run `pnpm check:release-claims`.
5. Leave `operate/deploy/k8s/overlays/*/kustomization.yaml` alone: the overlays name what production runs, and move only with the pin pull request.
6. Commit, push the branch, and open a pull request from it to main, so that the harness's verdict has somewhere to go.

### 3. Judge the candidate

`release-dispatch.yml` tags the push `vX.Y.Z-rc.N`, publishes the images and starts the harness, as on the other route; do not make rc tags by hand. Work SOP steps 2 and 5 to 9.

A hardening fix lands twice: on `release/X.Y.Z`, where the push cuts the next candidate, and on main, by its own pull request. Only fixes land on the release branch.

### 4. Tag and publish

The final tag must have the last candidate's git tree, or its images are rebuilt and nobody has judged them ([Final tag: the candidate ships](guides/Release-Strategy.md#final-tag-the-candidate-ships)). So commit nothing after the last candidate, not even a changelog touch-up, and compare the trees before you tag:

```bash
git fetch origin --tags
git switch release/X.Y.Z && git pull --ff-only
test "$(git rev-parse vX.Y.Z-rc.N^{tree})" = "$(git rev-parse HEAD^{tree})" && echo same
git tag vX.Y.Z
git push origin vX.Y.Z
```

1. **The tag** starts `image-build.yml`, which promotes the candidate's images and opens the `deploy/pin-X.Y.Z` pull request. Push it before anything is deployed, Netlify included. On 3 November 2026 tutors.dev was moved to the 17.1.0 candidate with no `v17.1.0` tag, and that night's harness judged 17.0.0. A tag is never moved or deleted: a mistake is fixed in the next version.
2. **The GitHub release**, published by a person from the tag with its notes, starts `release-assets.yml` and `npm-publish.yml`. Forget it and there are no assets, no npm publish and no word to Studio.
3. **Deploy** as in [step 8 of the release-please route](#what-people-do). The pin pull request also merges `vX.Y.Z` into main, with its version bump, CHANGELOG and claims. If it conflicts, `deploy-pin-pr.yml` says so: merge `release/X.Y.Z` into a branch off main by hand, land it, and run the workflow again with the version.
4. **Close the release branch's pull request** once the pin pull request is merged, and keep the branch, unmoved, as the release's snapshot.

### 5. Switch back

1. Check that main's `.github/release-please/manifest.json` names the version just released.
2. Set `last-release-sha` in `.github/release-please/config.json` to the commit on main that brought the release in (the pin pull request's squash), by pull request. main takes squash merges only, so the hand-made tag's commit is not in its history, and without this release-please reads back past the release and lists its changes again. 18.0.0 is why the setting is there today.
3. Turn the snapshot ruleset back on if it was turned off.
4. Set `RELEASE_PLEASE` to `true`. The next push to main opens the release pull request: check its version and that its notes start after the release you made.

## What to set up

All of this is in place; it is written down so that it can be checked, or made again. "Protect main" and "Protect release snapshots" are under Settings, Rules, Rulesets.

| What                                                                   | Where                                                                | Value                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The release GitHub App, `tutors-sdk-release`                           | `tutors-sdk` organisation, Settings, GitHub Apps                     | Repository permissions Contents, Pull requests and Issues read and write; installed on this repository only. Its token pushes the release pull request, the claims, the stamp and the pin pull request, so their CI starts by itself; events raised with `GITHUB_TOKEN` start no workflow                                           |
| `RELEASE_APP_CLIENT_ID` (variable), `RELEASE_APP_PRIVATE_KEY` (secret) | this repository, Actions                                             | The app's Client ID and private key                                                                                                                                                                                                                                                                                                 |
| `RELEASE_PLEASE` (variable)                                            | this repository, Actions                                             | `true`: the release-please route                                                                                                                                                                                                                                                                                                    |
| `RELEASE_PR_AUTO_CANDIDATE` (variable)                                 | this repository, Actions                                             | Optional. `true` cuts a candidate on every update of the release pull request instead of on demand: four image builds and a harness run each time                                                                                                                                                                                   |
| `HARNESS_TOKEN`, `QUAY_USERNAME`, `QUAY_PASSWORD` (secrets)            | this repository, Actions                                             | [Release-Strategy.md, Setup](guides/Release-Strategy.md#setup)                                                                                                                                                                                                                                                                      |
| npm trusted publisher, `npm` environment                               | npmjs.com and this repository's Environments                         | [Publishing the tutors program](guides/Release-Strategy.md#publishing-the-tutors-program-npm-and-jsr)                                                                                                                                                                                                                               |
| Merge settings                                                         | "Protect main", and Settings, General, Pull Requests                 | Squash only, with the pull request title as the commit subject and a blank message                                                                                                                                                                                                                                                  |
| Required checks                                                        | "Protect main", Require status checks to pass, source GitHub Actions | "CI success", "Release gate", "CHANGELOG.md has this pull request's line", "The tutors program's version covers its changes" and "The release's tutors version is not already on npm". A check that skips a pull request counts as passing. "The title is a Conventional Commit" runs on every pull request but is not required yet |
| Snapshot branches                                                      | "Protect release snapshots", on `refs/heads/release/*`               | Restrict updates, restrict deletions, block force pushes; creations are not restricted, so `release-please.yml` can make the branch. Bypass: repository admins and maintainers                                                                                                                                                      |
| Label `tutors-cli: no publish`                                         | Issues, Labels                                                       | Only people with triage or write access can apply it                                                                                                                                                                                                                                                                                |

## Follow-ups

- Require "The title is a Conventional Commit" in "Protect main".
- Publish the `tutors` npm package as a release-please component ([#735](https://github.com/tutors-sdk/tutors-mono-repo/issues/735)).
- Run `release-testing.yml` on the release pull request once it has passed by hand.
- Draft releases (attach, then publish) for immutable releases.
- The harness: treat `release-please--branches--main--components--tutors` merges as bookkeeping, and start the Main to RC forecast from the release pull request's head.
