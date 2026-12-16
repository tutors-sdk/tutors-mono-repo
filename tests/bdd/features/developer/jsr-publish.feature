@developer
Feature: Keeping the JSR names working after the move to npm
  As a lecturer whose course's netlify.toml runs deno run -A jsr:@tutors/tutors (or tutors-lite, or tutors-create)
  I want those names to keep building my course after Tutors leaves JSR and Deno for npm and Node
  So that a course I set up years ago still deploys, with the same code as npx tutors

  Issues #602 and #640. packages/jsr-forward holds one small package per JSR name a course's build command uses;
  each runs the matching command of the tutors npm package. npm-publish.yml publishes them after the npm package,
  with OIDC and provenance, planned by scripts/release/jsr-publish.mjs.

  Publishing waits on the repository variable PUBLISH_JSR_FORWARDERS, unset until `npx tutors` has settled. A
  version on JSR cannot be withdrawn, only yanked, so the forwarders are held back rather than shipped early:
  until the variable is set, JSR serves what it serves today and every existing course builds unchanged.

  @rule-0775 @ears-event-driven
  Rule: When a Tutors release is published and the repository enables publishing to JSR, tutors shall publish to JSR, after the tutors npm package, each forwarding package whose version JSR does not serve.

    Scenario: Only the versions JSR lacks are published
      Given the forwarding packages in the repository
      And JSR serves every version except "@tutors/tutors@5.4.0" and "@tutors/tutors-create@5.4.0"
      When the publish is planned
      Then the plan is "packages/jsr-forward/tutors, packages/jsr-forward/tutors-create"

    Scenario: Nothing is published when JSR has every version
      Given the forwarding packages in the repository
      And JSR serves every version
      When the publish is planned
      Then the plan is empty

    Scenario: The forwarding packages are published after the npm package
      Given the npm publish workflow
      Then its JSR job needs the npm job
      And the JSR job is the only place the repository sets up Deno

    Scenario: Nothing reaches JSR until the repository enables it
      Given the npm publish workflow
      Then its JSR job runs only when PUBLISH_JSR_FORWARDERS is "true"
      And the npm job does not wait on that variable

  @rule-0807 @ears-ubiquitous
  Rule: Tutors shall keep each JSR name an existing course's build command uses as a forwarding package that runs the same command of the tutors npm package, at the version npm publishes.

    Scenario Outline: Each JSR name runs its tutors command
      Given the forwarding package "<name>"
      Then it imports only the tutors npm package, at that package's version
      And it runs the tutors command "<command>"

      Examples:
        | name                  | command  |
        | @tutors/tutors        | build    |
        | @tutors/tutors-lite   | website  |
        | @tutors/tutors-create | create   |

    Scenario: tutors-create keeps its subcommands
      Given the forwarding package "@tutors/tutors-create"
      Then "validate", "rewire" and "import" pass through to the tutors command of the same name
