@developer
Feature: Releases from the release pull request
  As a maintainer of Tutors
  I want release-please to keep the next release's version and notes in one pull request, and merging it to ship the candidate the harness judged
  So that the path from main to production has no hand-made version, branch, tag or GitHub release in it

  The design is docs/RELEASES.md. release-please reads the Conventional Commit subjects that squash-merged pull
  requests leave on main (tools/scripts/checks/pr-title.ts holds the titles to that form), keeps the pull request on
  release-please--branches--main--components--tutors, and release-please.yml stamps its CHANGELOG.md (tools/scripts/release-changelog-stamp.ts).
  release-dispatch.yml cuts release candidates from that branch; release-please.yml tags a merged one and starts the
  image promotion, the release assets and the npm publish.

  @rule-0906 @ears-ubiquitous
  Rule: Tutors shall accept a pull request title only when it reads type(scope)!: subject with a type the release-please configuration knows, counting feat as a minor release, fix, perf, revert and security as a patch, and a ! after the type or scope as a major release.

    Scenario Outline: Titles release-please can read pass, with the release they ask for
      Given the pull request title check
      Then the title <title> passes as "<bump>"

      Examples:
        | title                                                                                  | bump  |
        | feat(reader): quiz wall (dom, screenshot)                                              | minor |
        | fix(reader): keep notebook pictures when the code style changes (dom)                 | patch |
        | perf(reader): load the code highlighter only for a course with code                    | patch |
        | security(reader): content locks are written by the server (persistence)                | patch |
        | feat(cli)!: the course tools move to npm (sbom)                                        | major |
        | docs: the release guide                                                                | none  |
        | build(deps): bump library/node from 26.14.0-bookworm-slim to 26.15.0-bookworm-slim     | none  |
        | Revert "feat(reader): quiz wall (dom)"                                                 | patch |

    Scenario Outline: Titles release-please cannot read fail, saying why
      Given the pull request title check
      Then the title <title> fails with "<reason>"

      Examples:
        | title                                                                      | reason                             |
        | Attach the static reader to every release                                  | not in Conventional Commits form   |
        | course-rules: V022 warns when a card's .md holds writing Tutors never shows | is not a type release-please knows |
        | Feat(reader): quiz wall                                                    | is not a type release-please knows |
        | fix(reader):no space                                                       | not in Conventional Commits form   |

    Scenario: The check knows exactly the types release-please is configured for
      Given the pull request title check
      Then its types are the types of the release-please configuration's changelog sections

  @rule-0907 @ears-event-driven
  Rule: When the release pull request carries version X.Y.Z, tutors shall put a vX.Y.Z heading of the month over the CHANGELOG.md entries under each product section's Unreleased heading, under an empty Unreleased heading, leaving a section with no unreleased entries or with that heading already unchanged.

    Scenario: Each section with unreleased entries gets the version heading
      Given a changelog whose "Reader" and "Development" sections have unreleased entries and whose "Live" section has none
      When it is stamped for "18.1.0" in "2026-12"
      Then the "Reader" and "Development" sections are stamped
      And each of them reads "### Unreleased", then "### v18.1.0 (2026-12)", then its entries
      And the "Live" section is unchanged
      And check:migrations reads "18.1.0" as a released version

    Scenario: Stamping twice changes nothing
      Given a changelog whose "Reader" and "Development" sections have unreleased entries and whose "Live" section has none
      When it is stamped for "18.1.0" in "2026-12"
      And it is stamped for "18.1.0" in "2027-01" again
      Then the second stamp changes nothing

    Scenario: The release workflow stamps the release pull request through the contents API
      Given the release-please workflow
      Then its stamp job runs the stamp script on the release pull request's CHANGELOG.md
      And it writes the stamped file to "release-please--branches--main--components--tutors" with the contents API, never with git credentials

  @rule-0908 @ears-event-driven
  Rule: When the release pull request's branch is pushed or dispatched, tutors shall tag its head as the next release candidate only once CHANGELOG.md is stamped for the version in package.json, and on a push only while the repository variable RELEASE_PR_AUTO_CANDIDATE is true.

    Scenario: The candidate dispatch reads the release pull request's version and waits for the stamp
      Given the release candidate dispatch workflow
      Then it runs on pushes to "release/**" and "release-please--branches--main--components--tutors" and by hand
      And on the release pull request's branch the version is package.json's
      And the head is not a candidate until the stamp check passes
      And a push is not a candidate unless RELEASE_PR_AUTO_CANDIDATE is "true"
      And the tagged head carries a "Release candidate" commit status
      And the harness verdict can be posted on the release pull request

  @rule-0909 @ears-event-driven
  Rule: When a release pull request has been merged, tutors shall tag the release with the workflow token and start the image promotion with require_promotion before it starts the release assets and the npm publish, starting neither when the images are not promoted.

    Scenario: Merging the release pull request promotes, then attaches and publishes
      Given the release-please workflow
      Then its release job tags with the workflow token and opens no pull request
      And its publish job starts "image-build.yml" on the tag with "require_promotion=true" and waits for it
      And it starts "release-assets.yml" and "npm-publish.yml" with the tag only after that run succeeded
      And the release-please action is pinned by commit

  @rule-0910 @ears-optional
  Rule: Where the repository variable RELEASE_PLEASE is not true, tutors shall neither tag a release nor open or update a release pull request.

    @active
    Scenario: With the switch every push to main tags a merged release pull request and keeps the next one
      Given the release-please workflow
      Then it runs on every push to "main", on a schedule and by hand, one run at a time and never cancelled
      And its pull request job keeps the release pull request after the release job has tagged

    @inactive
    Scenario: Without the switch nothing runs
      Given the release-please workflow
      Then its release job runs only in "tutors-sdk/tutors-mono-repo" and only when RELEASE_PLEASE is "true"
      And every other job needs the release job, or a job that needs it, and runs without the switch only if that job ran

  @rule-0911 @ears-ubiquitous
  Rule: Tutors shall leave the release pull request's bookkeeping out of the release changelog: its merge, its squash and the commits release-please pushes to its branch.

    Scenario: The release pull request is bookkeeping, a feature is not
      Given the release changelog's reading of first-parent commits
      Then the merge of "tutors-sdk/release-please--branches--main--components--tutors" as pull request 710 is bookkeeping
      And the squash "chore(release): 18.1.0 (#710)" is bookkeeping
      And the commit "chore(release): stamp CHANGELOG.md for v18.1.0" is bookkeeping
      And the squash "feat(reader): quiz wall (dom) (#711)" is pull request 711 and not bookkeeping

  @rule-0923 @ears-unwanted
  Rule: If a pull request to main adds no line under a "### Unreleased" heading of CHANGELOG.md, then tutors shall fail its CHANGELOG entry check, unless its head is a branch of this repository for the release pull request, a release/X.Y.Z branch, a Dependabot update or a deploy pin.

    Scenario: A line added under Unreleased is an entry, wherever its sub-heading
      Given a changelog with "### Unreleased" sections for "Reader" and "Development"
      When a pull request adds "- Quiz wall (dom) (PR #720)" under the Reader's "#### Features"
      Then the check finds one entry, in the "Reader" section

    Scenario: A (none) hint is an entry
      Given a changelog with "### Unreleased" sections for "Reader" and "Development"
      When a pull request adds "- The release gate (none) (PR #709)" under the Development's Unreleased heading
      Then the check finds one entry, in the "Development" section

    Scenario: A line under a released version, a heading or a blank line is not an entry
      Given a changelog with "### Unreleased" sections for "Reader" and "Development"
      When a pull request adds a line under "### v18.0.0 (2026-12)", a "#### Fixes" heading and a blank line under Unreleased
      Then the check finds no entry

    Scenario: The workflow exempts the bot and release branches by head branch, never by title
      Given the CHANGELOG entry workflow
      Then its job is skipped for this repository's "release-please--branches--main--components--tutors", "release/", "dependabot/" and "deploy/pin-" branches
      And nothing in it reads the pull request's title
      And it runs the check with Node, read-only and without credentials

  @rule-0924 @ears-event-driven
  Rule: When a pull request to main is opened or its head moves, tutors shall set the head's "Release gate" commit status to pending for this repository's release pull request whose head has no gate yet, and to success for any other pull request whose head has no gate.

    Scenario: Every pull request gets a gate, and only the release pull request waits
      Given the release gate workflow
      Then it runs on pull_request_target for pull requests to "main", with statuses write and no other permission
      And it checks nothing out and reads the pull request only through env
      And the release pull request's head is set pending only when it has no "Release gate" status
      And any other head is set success, "Not a release pull request", only when it has no "Release gate" status

  @rule-0925 @ears-event-driven
  Rule: When a release candidate is cut from the release pull request, tutors shall set the "Release gate" status of the candidate's commit pending, and set it to success only when the harness verdict for the rc tag that names that commit has exit code 0.

    Scenario Outline: The harness verdict decides the gate
      Given the release gate of candidate "18.1.0-rc.2"
      When the wait for the harness ended "<wait>" with the outcome "<outcome>"
      Then the gate is "<state>"

      Examples:
        | wait      | outcome         | state   |
        | done      | pass            | success |
        | done      | warn            | success |
        | done      | fail-overridden | success |
        | done      | fail            | failure |
        | done      | could-not-judge | failure |
        | done      | none            | error   |
        | timeout   | pending         | pending |
        | none      | none            | error   |
        | denied    | none            | error   |
        | ambiguous | none            | error   |
        | skipped   | none            | error   |

    Scenario: The cut sets the gate pending and the report sets it from the verdict
      Given the release candidate dispatch workflow
      Then cutting a candidate on "release-please--branches--main--components--tutors" sets its "Release gate" pending
      And the report workflow sets the "Release gate" of the candidate's commit from the verdict, whatever happened before it
      And the report workflow opens the gate only when the rc tag names that commit

  @rule-1006 @ears-event-driven
  Rule: When the harness verdict for a release candidate is posted on the release pull request, tutors shall link the "Release gate" status to that comment and the comment to the candidate's report page.

    Scenario: The gate opens the verdict, and the verdict opens the report
      Given a harness report of a candidate that ran at "2026-12-21T12:42:38.943Z"
      Then its comment links "https://tutors-sdk.github.io/tutors-release-harness/release-records/reports/2026-12-21T12-42-38Z-release/report.html"
      And the report workflow links the gate to the comment it posted, and to its own run when it posted none

    Scenario: A report whose time is not a time gets no report page link
      Given a harness report of a candidate that ran at "2026-12-21/../../evil"
      Then its comment links no report page

  @rule-0926 @ears-unwanted
  Rule: If a merged release pull request's head carries no "Release gate" success from a harness verdict, then tutors shall promote no image and start neither the release assets nor the npm publish.

    Scenario: The publish job checks the gate before anything is promoted
      Given the release-please workflow
      Then its publish job's first step reads the "Release gate" of the merged release pull request's head
      And only a success from GitHub Actions that says the candidate passed the release harness lets it go on
      And the publish job can read pull requests and statuses and write nothing but workflow runs

  @rule-0927 @ears-optional
  Rule: Where the repository variable RELEASE_PLEASE is true, tutors shall cut no release candidate from a release/X.Y.Z branch.

    @active
    Scenario: With release-please on, a hotfix goes through the release pull request
      Given the release candidate dispatch workflow
      Then a push to "release/18.0.1" with RELEASE_PLEASE "true" fails before a version is worked out, saying hotfixes go through the release pull request

    @inactive
    Scenario: With release-please off, a release branch is a candidate, as the rollback
      Given the release candidate dispatch workflow
      Then a push to "release/18.0.1" with RELEASE_PLEASE "false" works out version "18.0.1" from the branch

  @rule-0928 @ears-event-driven
  Rule: When a final release's images have been promoted after its release gate held, tutors shall create the branch release/X.Y.Z at the commit the vX.Y.Z tag names, leaving a branch already at that commit as it is.

    Scenario: The snapshot is made at the tag's commit, not main's head
      Given the snapshot job of the release-please workflow
      When "v18.1.0" names a commit and no "release/18.1.0" branch exists
      Then "release/18.1.0" is created at the tag's commit

    Scenario: An annotated tag is followed to its commit
      Given the snapshot job of the release-please workflow
      When "v18.1.0" is an annotated tag and no "release/18.1.0" branch exists
      Then "release/18.1.0" is created at the commit the tag object names

    Scenario: A retry finds the branch already at the tag's commit
      Given the snapshot job of the release-please workflow
      When "release/18.1.0" already points at the commit "v18.1.0" names
      Then the job succeeds and creates nothing

  @rule-0929 @ears-unwanted
  Rule: If the release/X.Y.Z branch already points at a commit other than the one the vX.Y.Z tag names, then tutors shall fail the snapshot and leave the branch where it is.

    Scenario: A branch at another commit is reported, not moved
      Given the snapshot job of the release-please workflow
      When "release/18.1.0" points at another commit than "v18.1.0" names
      Then the job fails naming both commits and writes no ref

  @rule-0931 @ears-unwanted
  Rule: If the tag is not a final vX.Y.Z tag, or the release gate or the image promotion did not succeed, then tutors shall create no release/X.Y.Z snapshot.

    Scenario: A release candidate's tag gets no snapshot
      Given the snapshot job of the release-please workflow
      When it is given the tag "v18.1.0-rc.2"
      Then the job fails and writes no ref

    Scenario: The snapshot waits for the gate and the promotion
      Given the snapshot job of the release-please workflow
      Then it runs only when the publish job says the images were promoted
      And the publish job says so only on the promotion step's last line, after the release gate check

  @rule-0930 @ears-event-driven
  Rule: When a release/X.Y.Z branch is pushed at the commit its vX.Y.Z tag names, tutors shall cut no release candidate from it and finish the run without a failure.

    Scenario Outline: A snapshot push is skipped, whatever the switch
      Given the release candidate dispatch workflow
      When "release/18.1.0" is pushed at the commit "v18.1.0" names, with RELEASE_PLEASE "<switch>"
      Then the run succeeds, cuts no candidate and says it is a snapshot

      Examples:
        | switch |
        | true   |
        | false  |

    Scenario: Any other push to a release branch is still refused while the switch is on
      Given the release candidate dispatch workflow
      When "release/18.1.0" is pushed at another commit than "v18.1.0" names, with RELEASE_PLEASE "true"
      Then the run fails, saying hotfixes go through the release pull request

  @rule-0951 @ears-ubiquitous
  Rule: Tutors shall keep the release pull request in release-please's single-package form, its notes shown open under Added, Fixed, Security, Reverts, Changed, Documentation and Testing with no commit type hidden, on the branch release-please--branches--main--components--tutors that every release workflow names.

    Scenario: The notes are grouped like a changelog, with nothing hidden
      Given the release-please configuration
      Then it keeps a pull request of its own for the one package
      And its changelog sections are "Added, Fixed, Security, Reverts, Changed, Documentation, Testing" in that order
      And no changelog section is hidden

    Scenario: Every release workflow names the release pull request's branch
      Given the release-please configuration
      Then its release pull request's branch, from its component and main, is "release-please--branches--main--components--tutors"
      And every release-please branch the workflows and release scripts name is that branch
