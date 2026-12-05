@developer
Feature: The tutors program on npm
  As a lecturer whose computer, Netlify build or CI has Node and not Deno
  I want the one tutors program from npm, as `npx tutors`
  So that a course builds and validates with the tools that come with Node, as JSR and Deno are retired

  Step 1 of the single-runtime plan proposed in #574 (section 7 of its REPO_STRUCTURE_PLAN.md). packages/npm/tutors bundles
  packages/jsr/tutors-cli, the program Rule 0777 describes, with the Tutors libraries it is made of; every other
  package it imports is an npm dependency. JSR and the compiled release assets keep working beside it.

  @rule-0804 @ears-ubiquitous
  Rule: Tutors shall run the tutors program from its npm package under Node 22 or later, bundling the Tutors libraries it is made of and naming every other package the program imports as a dependency of that package.

    Scenario: The package is the tutors program, at the program's version
      Given the tutors npm package
      Then its name is "tutors" and its "tutors" command runs "./dist/tutors.mjs"
      And it needs Node "22" or later
      And its version is the tutors program's version
      And it ships only the bundled program

    Scenario: Every package the program imports is a dependency
      When the tutors npm package is bundled
      Then the bundle imports no Tutors library and nothing from JSR
      And every package it imports is in the package's dependencies
      And every dependency is a package it imports

    Scenario: tutors create asks its questions under Node
      Given the tutors npm package is bundled
      When "tutors create" is run under Node in an empty folder with a course name and the default for every other answer
      Then it makes the course in a folder named for the course
      And the folder has a course.md

    Scenario Outline: Deno specifiers become their npm packages
      Given how the bundler resolves an import
      Then "<specifier>" is bundled as an import of "<npm>"

      Examples:
        | specifier                                    | npm                          |
        | npm:js-yaml@^4                               | js-yaml                      |
        | npm:@scope/name@^1/sub                       | @scope/name/sub              |
        | @vento/vento                                 | ventojs                      |
        | jsr:@vento/vento@1.14.0/plugins/auto_trim.ts | ventojs/plugins/auto_trim.js |

    Scenario: CI packs the package, installs it with npm and builds a course as the generator does
      Given the CI workflow
      Then a job packs the tutors npm package and installs the packed file with npm
      And it builds the corpus course with the installed tutors and with deno run of the generator, and compares them
      And it runs on Linux and on Windows, under Node 22 and the repository's Node

  @rule-0805 @ears-event-driven
  Rule: When a Tutors release is published, tutors shall publish the tutors npm package with npm provenance, through npm trusted publishing, unless npm already has that version.

    Scenario: A final release publishes, a candidate does not
      Given the npm publish workflow
      Then it runs when a release is published, and by hand
      And it publishes only for a final release, never a prerelease

    Scenario: No npm token is stored
      Given the npm publish workflow
      Then the publish job may request an OIDC token
      And it publishes with provenance
      And it names no npm token secret

    Scenario: A version npm already has is not published again
      Given the npm publish workflow
      Then it asks npm for the package's version before publishing
      And after publishing it installs that version from the registry and runs it
