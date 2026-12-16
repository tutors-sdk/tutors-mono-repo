@developer
Feature: Releases from the release pull request
  As a maintainer of Tutors
  I want release-please to keep the next release's version and notes in one pull request, and merging it to ship the candidate the harness judged
  So that the path from main to production has no hand-made version, branch, tag or GitHub release in it

  The design is docs/RELEASES.md. release-please reads the Conventional Commit subjects that squash-merged pull
  requests leave on main (tools/scripts/checks/pr-title.ts holds the titles to that form), keeps the pull request on
  release-please--branches--main, and release-please.yml stamps its CHANGELOG.md (tools/scripts/release-changelog-stamp.ts).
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
      Then its pull request job runs the stamp script on the release pull request's CHANGELOG.md
      And it writes the stamped file to "release-please--branches--main" with the contents API, never with git credentials

  @rule-0908 @ears-event-driven
  Rule: When the release pull request's branch is pushed or dispatched, tutors shall tag its head as the next release candidate only once CHANGELOG.md is stamped for the version in package.json, and on a push only while the repository variable RELEASE_PR_AUTO_CANDIDATE is true.

    Scenario: The candidate dispatch reads the release pull request's version and waits for the stamp
      Given the release candidate dispatch workflow
      Then it runs on pushes to "release/**" and "release-please--branches--main" and by hand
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
      Then it runs on every push to "main" and by hand, one run at a time and never cancelled
      And its pull request job keeps the release pull request after the release job has tagged

    @inactive
    Scenario: Without the switch nothing runs
      Given the release-please workflow
      Then its release job runs only in "tutors-sdk/tutors-mono-repo" and only when RELEASE_PLEASE is "true"
      And every other job needs the release job

  @rule-0911 @ears-ubiquitous
  Rule: Tutors shall leave the release pull request's bookkeeping out of the release changelog: its merge, its squash and the commits release-please pushes to its branch.

    Scenario: The release pull request is bookkeeping, a feature is not
      Given the release changelog's reading of first-parent commits
      Then the merge of "tutors-sdk/release-please--branches--main" as pull request 710 is bookkeeping
      And the squash "chore(release): 18.1.0 (#710)" is bookkeeping
      And the commit "chore(release): stamp CHANGELOG.md for v18.1.0" is bookkeeping
      And the squash "feat(reader): quiz wall (dom) (#711)" is pull request 711 and not bookkeeping
