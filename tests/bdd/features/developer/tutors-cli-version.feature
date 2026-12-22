@developer
Feature: The tutors program's version covers what it ships
  As a maintainer of Tutors
  I want a change to the tutors npm program to come with a version npm does not have yet
  So that npm-publish.yml, which skips a version npm already has, never leaves a change unpublished

  The tutors npm package keeps its own version line (5.x; courses run npx tutors@5). What it ships is esbuild's
  input graph for the npm bundle (bundleInputs in src/apps/cli/npm/tutors/build.mjs), which takes in src/apps/cli and
  the Tutors libraries under src/course. tools/scripts/checks/tutors-cli-version.ts intersects that graph with the
  diff; tutors-cli-version.yml runs it on every pull request to main and on the release pull request.

  @rule-0932 @ears-unwanted
  Rule: If a pull request to main changes a file the tutors npm bundle compiles in, and its package.json names a version npm already has or one not above npm's latest, then tutors shall fail its tutors version check, unless it carries the label "tutors-cli: no publish".

    Scenario Outline: What the pull request changes decides what it needs
      Given npm has tutors "5.3.0" and "5.4.0"
      And a pull request that changes <change>
      When its version goes from "<base>" to "<head>" with the labels "<labels>"
      Then the tutors version check says "<result>"

      Examples:
        | change                                   | base  | head  | labels                 | result     |
        | a generator file under src/course only   | 5.4.0 | 5.4.0 |                        | needs-bump |
        | a reader page                            | 5.4.0 | 5.4.0 |                        | unchanged  |
        | a generator file under src/course only   | 5.4.0 | 5.5.0 |                        | bumped     |
        | a generator file under src/course only   | 5.5.0 | 5.5.0 |                        | pending    |
        | a generator file under src/course only   | 5.4.0 | 5.4.0 | tutors-cli: no publish | exception  |
        | a generator file under src/course only   | 5.4.0 | 5.3.1 |                        | needs-bump |

    Scenario: The bundle's own input graph, not a directory, says what ships
      Given the tutors npm bundle's input files
      Then they include the generator libraries under "src/course" and the program under "src/apps/cli"
      And they include no reader file under "src/apps/reader"
      And a file moved without a change is not a change

  @rule-0933 @ears-unwanted
  Rule: If npm cannot be read while the tutors program changed, then tutors shall report the registry failure, as a result apart from a pass and from a needed bump.

    Scenario: The registry fails
      Given a pull request that changes a generator file under src/course only
      When npm answers with "HTTP 503"
      Then the tutors version check says "registry-error" with exit code 2
      And reading npm through a fetch that throws gives an error, not a version list

  @rule-0934 @ears-event-driven
  Rule: When a label is added to or removed from a pull request to main, tutors shall run its tutors version check again with the pull request's labels.

    Scenario: The workflow reruns on labels and reads them through env
      Given the tutors version workflow
      Then it runs on "labeled" and "unlabeled" as well as on pushes
      And its jobs read the labels only through the LABELS environment variable, with contents read and nothing else

  @rule-0935 @ears-event-driven
  Rule: When the release pull request changes, tutors shall check every file the tutors npm bundle compiles in that changed since the last release's tag against npm, failing a version npm already has unless the release pull request carries the label "tutors-cli: no publish".

    Scenario: The release pull request is checked from the last release, not from main
      Given the tutors version workflow
      Then its release job runs only on this repository's "release-please--branches--main--components--tutors"
      And it diffs from the tag of the version main's release-please manifest records
      And its pull request job does not run on the release pull request

    Scenario Outline: Changes since the last release need an unpublished version or a recorded skip
      Given npm has tutors "5.3.0" and "5.4.0"
      When the release pull request ships changed program files at "<head>" with the labels "<labels>"
      Then the tutors version check says "<result>"

      Examples:
        | head  | labels                 | result     |
        | 5.4.0 |                        | needs-bump |
        | 5.4.0 | tutors-cli: no publish | exception  |
        | 5.5.0 |                        | bumped     |
