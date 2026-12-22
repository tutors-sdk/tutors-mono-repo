# OpenSSF Scorecard — Baseline

[OpenSSF Scorecard](https://github.com/ossf/scorecard) assesses a project's
supply-chain security posture across ~18 automated checks and produces an
aggregate score out of 10. This complements the existing
[zizmor](../../.github/workflows/zizmor.yml) workflow (which audits GitHub
Actions specifically) with a broader repository-level view.

## How it runs here

- **CI:** [`.github/workflows/scorecard.yml`](../../.github/workflows/scorecard.yml)
  runs weekly (and on pushes to `main`), publishes to the public OpenSSF
  dashboard, and uploads SARIF to GitHub code scanning.
- **Locally:** [`tools/scripts/scorecard-local.sh`](../../tools/scripts/scorecard-local.sh)
  reuses your `gh` login token. It uses `scorecard` from `PATH`, else Docker,
  else downloads the released binary to `~/.cache/scorecard`.

  ```bash
  tools/scripts/scorecard-local.sh                 # full run
  tools/scripts/scorecard-local.sh --checks SAST   # single check
  SCORECARD_FORMAT=json tools/scripts/scorecard-local.sh > scorecard.json
  ```

## Current result and plan (2026-12-16)

Scorecard v5.6.0 (scorecard-action v2.5.0) on main at `5a91922`, the `src/` layout since #681. The run's
SARIF, the code-scanning alerts with tool Scorecard and the public API
(`api.securityscorecards.dev`, dated 2026-12-16T20:29Z) agree.

**Aggregate score: 8.3 / 10** (6.4 at the baseline below)

The aggregate is a weighted mean: Critical checks weigh 10, High 7.5, Medium 5 and Low 2.5 (105 in all
here), so one point on a High check is worth +0.07, on a Medium check +0.05 and on a Low check +0.02.

| Score | Check | Risk | Why not 10 | Kind of fix |
|------:|-------|------|------------|-------------|
| 0 | Signed-Releases | High | None of the last four releases with assets (v18.0.0, v18.0.0-rc.1, v17.1.0-rc.1, v17.0.0) carries a signature or provenance file | repository: sign each new release (below); setting: immutable releases |
| 2 | CII-Best-Practices | Low | Badge [15165](https://www.bestpractices.dev/projects/15165) is "in progress" at 0% of passing | practice: answer the questionnaire |
| 4 | Branch-Protection | High | Tier 2 is incomplete: no "up to date before merging", no "approval of the most recent push"; then 1 approval, no code-owner review, stale approvals kept | setting (ruleset) |
| 6 | Vulnerabilities | High | 4 advisories: semver (root), vite 8.3.5 (root), ws and zod 3 (the Lighthouse runner's own lockfile) | repository: dependency updates |
| 9 | Pinned-Dependencies | Medium | 3 `npm install` commands are not hash-pinned (0 of 3 npm commands; every action and image is pinned) | none worth making (below) |
| 9 | SAST | Medium | 22 of the last 30 commits on main had a passing CodeQL check on their PR; #681 and #688 merged with CodeQL failing | practice, plus a ruleset rule |
| 10 | Binary-Artifacts, CI-Tests, Code-Review, Contributors, Dangerous-Workflow, Dependency-Update-Tool, Fuzzing, License, Maintained, Packaging, Security-Policy, Token-Permissions | | | |

### Repository changes

| Change | Moves | Expected gain |
|---|---|---|
| Scorecard v5.7.0, scorecard-action v2.6.0 (#703) | Lets immutable releases count for Signed-Releases and Pinned-Dependencies, and a ruleset merge queue count as "up to date" for Branch-Protection; osv-scanner 2.7.1 | none by itself; makes the settings below count |
| vite 8.3.8, Lighthouse 13.8.0, the Lighthouse runner in Dependabot (#701) | Vulnerabilities 6 → 9 | +0.21 |
| semver 7.8.6 (#692) | Vulnerabilities 9 → 10 | +0.07 |
| Attest each release's parts and attach `tutors-X.Y.Z.sigstore.json` (#704) | Signed-Releases 0 → 8, by 1.6 for each new release until the last five all carry one | +0.11 a release, +0.57 in all |

Not changed, on purpose:

- **Pinned-Dependencies stays 9.** The score is weighted by count (130 GitHub-owned actions, 80 third-party actions and 7 images, all pinned, against 3 npm commands) and rounds down, so it reaches 10 only when all three npm commands are pinned. Two install pnpm at the exact `packageManager` version (`Dockerfile:44`, `.devcontainer/post-create.sh:7`); hash-pinning them would need a separate lockfile kept in step with `package.json`, for no score unless the third goes too. The third (`ci.yml`, the packed `tutors` package installed with npm) exists to install from the package's ranges the way a lecturer's `npx` does, so pinning it would defeat the job.
- **Webhooks** is not scored: it needs a token with webhook read access.

### Settings (an admin, in GitHub)

The "Protect main" ruleset (Settings → Rules → Rulesets) has no bypass actors, blocks deletion and force pushes, requires a pull request with 1 approval and the "CI success" check. Tier by tier:

| Setting | Where | Cost to contributors | Expected gain |
|---|---|---|---|
| Require branches to be up to date before merging | Protect main → Require status checks to pass → tick it | A PR behind main must be updated, and CI re-run, before it merges | with the next row: Branch-Protection 4 → 8, +0.29 (tier 3, a required status check, is already met) |
| Require approval of the most recent reviewable push | Protect main → Require a pull request before merging | Whoever pushed last cannot be the approver | see above |
| Required approvals 2, and Require review from Code Owners | same | Two maintainers review every PR; CODEOWNERS names `@tutors-sdk/maintainers` for everything | 8 → 9, +0.07 |
| Dismiss stale pull request approvals when new commits are pushed | same | Any push after approval needs a new approval | 9 → 10, +0.07 |
| Require code scanning results: CodeQL, security alerts "High or higher", alerts "Errors" | Protect main → Add rule | A PR that adds a high alert waits for a fix or a dismissal | SAST 9 → 10 once #681 and #688 leave the last 30 commits, +0.05 |
| Release immutability | Settings → General → Releases | Assets can't be added after publishing. **Not yet**: release-assets.yml attaches assets to a published release, so the flow must become draft → attach → publish first | Signed-Releases 10 for each such release (with Scorecard v5.7.0), +0.71 in all instead of +0.57 |

Not scored, but worth turning on: Settings → Actions → General → Workflow permissions to "Read repository contents" (now "Read and write"; every workflow already declares its own permissions, so nothing changes for them), Settings → Security → Private vulnerability reporting (now off), Secret scanning and push protection (now off), and Dependabot security updates (now off, so the `npm-security` and `actions-security` groups in `dependabot.yml` never open a PR). "Allow GitHub Actions to create and approve pull requests" is on; `deploy-pin-pr.yml` falls back to `GITHUB_TOKEN` to open its PR when its app token is missing, so turn it off only once that app token is set.

### Practice

- **SAST:** merge only with the CodeQL check green, or dismiss the alert with a reason first. Open CodeQL alerts on main today: #207 (`js/xss-through-dom`, high), #208 (`js/html-constructed-from-input`), #209 and #210 (`js/double-escaping` in the vendored `pdf.worker.min.mjs`).
- **CII-Best-Practices:** passing is worth 5 (+0.07), silver 7, gold 10.
- **Maintained, Code-Review, Contributors** are 10 and stay there while PRs keep being reviewed and the project keeps its activity.

### Where it can get to

8.3 now; about 8.6 with the advisories fixed; about 8.9 with the two tier-2 ruleset settings; about 9.4 once five releases carry a signed attestation (9.6 with immutable releases); about 9.7 with every setting and a passing badge (9.8 with immutable releases). Pinned-Dependencies holds the rest back, as above.

## Baseline results (2026-08-31)

Captured 2026-08-31 with Scorecard v5.5.0 against `tutors-sdk/tutors-mono-repo`
using a standard user token.

**Aggregate score: 6.4 / 10**

| Score | Check | Notes |
|------:|-------|-------|
| 10/10 | Binary-Artifacts | No binaries committed. |
| 10/10 | Dangerous-Workflow | No dangerous Actions patterns. |
| 10/10 | Dependency-Update-Tool | Update tooling detected. |
| 10/10 | Fuzzing | Project is fuzzed. |
| 10/10 | License | License file present. |
| 10/10 | Pinned-Dependencies | All dependencies pinned (result of the zizmor hardening). |
| 10/10 | Security-Policy | `.github/SECURITY.md` present. |
| 10/10 | Token-Permissions | Workflow tokens follow least privilege. |
|  6/10 | Contributors | 2 contributing organizations. |
|  5/10 | CI-Tests | 6 of 12 recent merged PRs had a CI check. |
|  5/10 | Vulnerabilities | 5 open advisories in dependencies (see below). |
|  3/10 | Code-Review | 4 of 13 changesets were approved before merge. |
|  1/10 | SAST | SAST tool run on only 5 of 27 commits. |
|  0/10 | Branch-Protection | Not enabled on `main`. (Also under-reported without an admin token.) |
|  0/10 | CII-Best-Practices | No OpenSSF best-practices badge. |
|  0/10 | Maintained | Repo created < 90 days ago; rises with sustained activity. |
|   ?   | Packaging | No packaging workflow detected. |
|   ?   | Signed-Releases | No releases found yet. |

### Open vulnerabilities flagged (Vulnerabilities: 5/10)

- https://osv.dev/GHSA-29g2-3rmr-qm68
- https://osv.dev/GHSA-55q2-fjhq-7xh7
- https://osv.dev/GHSA-5p4m-2wfm-xmqj
- https://osv.dev/GHSA-2v37-7h3g-55p8
- https://osv.dev/GHSA-q8mj-m7cp-5q26

## Remediations suggested at the baseline (2026-08-31)

1. **Branch-Protection (0 → high):** enable protection on `main` — require PRs,
   ≥1 approving review, and passing status checks. Biggest single-check gain,
   and it also lifts Code-Review over time.
2. **SAST (1):** the repo already has zizmor + CodeQL-compatible SARIF upload.
   Add a CodeQL workflow (or run it on PRs) so SAST coverage counts per commit.
3. **Code-Review (3):** enforce review-before-merge via branch protection;
   avoid direct pushes / self-merges.
4. **Vulnerabilities (5):** triage the 5 advisories above (`pnpm audit`,
   bump/override transitive deps).
5. **CII-Best-Practices (0 → in progress):** register at https://www.bestpractices.dev/ and complete the self-assessment (see #132).
6. **Branch-Protection token:** set a fine-grained read-only `SCORECARD_TOKEN`
   secret (administration:read + metadata:read) so CI reads protection settings
   accurately instead of scoring 0 by default.

Checks marked `?` are not scored (no packaging workflow / no releases yet) and
do not drag the aggregate down.
