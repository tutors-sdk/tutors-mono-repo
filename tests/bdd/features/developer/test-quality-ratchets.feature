@developer
Feature: Test quality ratchets
  As a maintainer of Tutors
  I want coverage and mutation scores measured honestly and held by floors that only rise
  So that a change cannot quietly make the test suite weaker

  The floors live in tests/suite-health/coverage-floors.json, tests/mutation/mutation-floors.json and
  tests/mutation/nightly-mutation-floors.json. The checks are tools/scripts/checks/coverage-floors.ts and
  tools/scripts/checks/mutation-floors.ts.

  @rule-0110 @ears-ubiquitous
  Rule: Tutors shall measure test coverage over every TypeScript source file under the packages and app source directories, including files that no test imports.

    Scenario: A module no test imports is inside the coverage measure
      Given the repository's coverage configuration
      Then the scaffolder source file "src/course/creation/src/generate.ts" shall be measured
      And the time dashboard source file "src/apps/time/src/lib/enrichCourseUserFields.ts" shall be measured
      And the course package source file "src/services/course/src/course/services/lo-tree.ts" shall be measured

    Scenario: Test files and generated files stay out of the measure
      Given the repository's coverage configuration
      Then the test file "src/course/creation/test/scaffolder.test.ts" shall not be measured
      And the generated file "src/apps/reader/.svelte-kit/types/src/routes/proxy+layout.ts" shall not be measured
      And the declaration file "src/course/model/src/types/ambient.d.ts" shall not be measured

  @rule-0111 @ears-unwanted
  Rule: If total or per-package test coverage falls below its recorded floor, then tutors shall fail the coverage check and name the scope and metric.

    Scenario: A package below its floor fails the check
      Given recorded coverage floors where "src/course/model/src/**" holds statements at 83 percent
      When the measured statement coverage of "src/course/model/src" is 82.9 percent
      Then the coverage check shall report "below-floor: src/course/model/src/** statements 82.9% < floor 83%"

    Scenario: The total below its floor fails the check
      Given recorded coverage floors where the total holds lines at 56 percent
      When the measured total line coverage is 55.5 percent
      Then the coverage check shall report "below-floor: total lines 55.5% < floor 56%"

    Scenario: The coverage run enforces the recorded floors
      Given the repository's coverage configuration
      Then its coverage thresholds shall equal the recorded coverage floors

  @rule-0112 @ears-unwanted
  Rule: If measured test coverage is 2 or more points above its recorded floor, then tutors shall fail the coverage check until the floor is raised.

    Scenario: Coverage that rose past the margin demands a raised floor
      Given recorded coverage floors where "src/course/model/src/**" holds statements at 83 percent
      When the measured statement coverage of "src/course/model/src" is 85.4 percent
      Then the coverage check shall report "stale-floor: src/course/model/src/** statements 85.4% >= floor 83% + 2; raise it to 85"

    Scenario: Coverage within the margin passes
      Given recorded coverage floors where "src/course/model/src/**" holds statements at 83 percent
      When the measured statement coverage of "src/course/model/src" is 84.9 percent
      Then the coverage check shall report nothing for "src/course/model/src/**"

    Scenario: Updating the floors raises them and never lowers one
      Given recorded coverage floors where "src/course/model/src/**" holds statements at 83 percent
      When the measured statement coverage of "src/course/model/src" is 85.4 percent
      And the floors are updated from the measurement
      Then the statement floor of "src/course/model/src/**" shall be 85
      When the measured statement coverage of "src/course/model/src" later falls to 60 percent
      And the floors are updated again
      Then the statement floor of "src/course/model/src/**" shall still be 85

  @rule-0113 @ears-event-driven
  Rule: When the nightly workflow runs, tutors shall run mutation testing and fail the nightly run if the mutation score is below the break threshold of 90 percent.

    Scenario: The nightly workflow runs mutation testing and its failure fails the night
      Given the nightly workflow
      Then it shall have a job that runs "pnpm test:mutation"
      And the job that reports the night shall fail when the mutation job fails

    Scenario: Stryker breaks below 90 percent
      Given the Stryker configuration
      Then its break threshold shall be at least 90
      And it shall write a JSON report

  @rule-0114 @ears-unwanted
  Rule: If a mutated module's mutation score is below its recorded floor, then tutors shall fail the mutation floor check and name the module.

    Scenario: A module below its floor fails the check
      Given a recorded mutation floor of 85 percent for "src/course/model/src/utils/lo-utils.ts"
      When Stryker kills 84 and misses 16 of the mutants in "src/course/model/src/utils/lo-utils.ts"
      Then the mutation floor check shall report "below-floor: src/course/model/src/utils/lo-utils.ts 84% < floor 85%"

    Scenario: A module whose score rose past the margin demands a raised floor
      Given a recorded mutation floor of 85 percent for "src/course/model/src/utils/lo-utils.ts"
      When Stryker kills 90 and misses 10 of the mutants in "src/course/model/src/utils/lo-utils.ts"
      Then the mutation floor check shall report "stale-floor: src/course/model/src/utils/lo-utils.ts 90% >= floor 85% + 2; raise it to 90"

    Scenario: A mutated module with no floor fails the check
      Given a recorded mutation floor of 85 percent for "src/course/model/src/utils/lo-utils.ts"
      When Stryker kills 5 and misses 5 of the mutants in "src/course/generator/src/utils/lr-utils.ts"
      Then the mutation floor check shall report "unfloored: src/course/generator/src/utils/lr-utils.ts scored 50% and has no floor"

    Scenario: Every module Stryker mutates has a recorded floor
      Given the Stryker configuration
      Then every module it mutates shall have a recorded mutation floor

  @rule-0115 @ears-ubiquitous
  Rule: Tutors shall load the mutation test run with the same workspace aliases and setup files as the main test run, so every test file it lists can reach the modules it mutates.

    Scenario: The mutation run resolves the workspace the way the main run does
      Given the repository's coverage configuration
      And the mutation test configuration
      Then the mutation run shall resolve the same workspace aliases as the main run
      And the mutation run shall load the same setup files as the main run

    Scenario: Every library suite the mutation run lists is one the main run also collects
      Given the mutation test configuration
      Then every test file pattern it lists shall fall under the main run's test files

  @rule-0116 @ears-event-driven
  Rule: When the nightly workflow runs, tutors shall mutation-test every TypeScript source file under the packages source directories against the unit, BDD and contract suites.

    Scenario: The nightly workflow runs the comprehensive mutation run and its failure fails the night
      Given the nightly workflow
      Then it shall have a job that runs "pnpm test:mutation:nightly"
      And the job that reports the night shall fail when the mutation job fails

    Scenario: Every package source file the coverage run measures is mutated
      Given the nightly Stryker configuration
      Then every package source file the coverage run measures shall be mutated
      And the scaffolder source file "src/course/creation/src/scaffolder.ts" shall be mutated
      And the course service "src/services/course/src/course/services/course.svelte.ts" shall be mutated

    Scenario: The comprehensive run collects the unit, BDD and contract suites
      Given the nightly mutation test configuration
      Then it shall collect the unit test "tests/unit/model/lo-utils.test.ts"
      And it shall collect the BDD steps "tests/bdd/steps/developer/test-quality-ratchets.steps.ts"
      And it shall collect the contract test "tests/contract/model-lib-api.test.ts"
      And the nightly run shall resolve the same workspace aliases and setup files as the main run

  @rule-0117 @ears-unwanted
  Rule: If a module's score in the nightly mutation run is below its nightly floor or the module has no nightly floor, then tutors shall fail the nightly run and name the module.

    Scenario: The nightly job checks every module against the nightly floors
      Given the nightly workflow
      Then the job that runs "pnpm test:mutation:nightly" shall check "reports/mutation-nightly/mutation.json" against "tests/mutation/nightly-mutation-floors.json"

    Scenario: A module below its nightly floor fails the night
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      When the nightly run kills 69 and misses 31 of the mutants in "src/services/course/src/course/services/course.svelte.ts"
      Then the nightly floor check shall fail with "below-floor: src/services/course/src/course/services/course.svelte.ts 69% < floor 70%"

    Scenario: A new library module without a nightly floor fails the night
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      When the nightly run kills 3 and misses 1 of the mutants in "src/course/model/src/new-module.ts"
      Then the nightly floor check shall fail with "unfloored: src/course/model/src/new-module.ts scored 75% and has no floor"

    Scenario: Every nightly floor names a package source file the nightly run mutates
      Given the nightly Stryker configuration
      Then every recorded nightly mutation floor shall name a package source file it mutates

  @rule-0118 @ears-unwanted
  Rule: If the nightly mutation run leaves any tracked file changed, then tutors shall fail the nightly run.

    Scenario: The nightly job proves the tree is clean after mutating in place
      Given the nightly workflow
      Then the job that runs "pnpm test:mutation:nightly" shall run "git diff --exit-code --stat" after it, even when it fails

    Scenario: Stryker rewrites only the files it mutates
      Given the nightly Stryker configuration
      Then it shall mutate the source files in place
      And it shall not add type-check suppressions to files it does not mutate

  @rule-0119 @ears-event-driven
  Rule: When a module's score in the nightly mutation run is 2 or more points above its nightly floor, tutors shall report the floor to raise in the nightly summary without failing the nightly run.

    Scenario: A module that rose past the margin is reported and the night passes
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      When the nightly run kills 80 and misses 20 of the mutants in "src/services/course/src/course/services/course.svelte.ts"
      Then the nightly summary shall report "stale-floor: src/services/course/src/course/services/course.svelte.ts 80% >= floor 70% + 2; raise it to 80"
      And the nightly floor check shall pass

    Scenario: The nightly job warns on stale floors and writes the step summary
      Given the nightly workflow
      Then the job that runs "pnpm test:mutation:nightly" shall check floors with "--stale warn" and "--summary"

  @rule-0618 @ears-unwanted
  Rule: If a pull request changes a library module whose mutation score on that pull request is below its nightly floor, or that has no nightly floor, then tutors shall fail the pull request and name the module.

    Scenario: A changed module below its nightly floor fails the pull request
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      And a pull request that changes "src/services/course/src/course/services/course.svelte.ts"
      When the pull request's mutation run kills 69 and misses 31 of the mutants in "src/services/course/src/course/services/course.svelte.ts"
      Then the pull request's mutation check shall fail with "below-floor: src/services/course/src/course/services/course.svelte.ts 69% < floor 70%"

    Scenario: A new library module without a nightly floor fails the pull request
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      And a pull request that changes "src/course/model/src/new-module.ts"
      When the pull request's mutation run kills 3 and misses 1 of the mutants in "src/course/model/src/new-module.ts"
      Then the pull request's mutation check shall fail with "unfloored: src/course/model/src/new-module.ts scored 75% and has no floor"

    Scenario: A module that rose past its floor on a pull request passes and is reported
      Given a recorded nightly mutation floor of 70 percent for "src/services/course/src/course/services/course.svelte.ts"
      And a pull request that changes "src/services/course/src/course/services/course.svelte.ts"
      When the pull request's mutation run kills 80 and misses 20 of the mutants in "src/services/course/src/course/services/course.svelte.ts"
      Then the pull request's mutation check shall pass
      And it shall report "stale-floor: src/services/course/src/course/services/course.svelte.ts 80% >= floor 70% + 2; raise it to 80"

  @rule-0619 @ears-event-driven
  Rule: When a pull request changes a library module, tutors shall mutate the library modules it changes, and only those, with the nightly mutation configuration.

    Scenario: Only the changed library modules are mutated
      Given the nightly Stryker configuration
      When a pull request changes "src/course/model/src/utils/lo-utils.ts", "tests/unit/model/lo-utils.test.ts", "src/apps/reader/src/hooks.client.ts" and "src/course/model/src/types/ambient.d.ts"
      Then the pull request's mutation run shall mutate only "src/course/model/src/utils/lo-utils.ts"

    Scenario: The pull request workflow runs the changed-module mutation gate
      Given the pull request workflow
      Then a job shall run "pnpm test:mutation:pr" and write the step summary
      And that job shall run "git diff --exit-code --stat" after it, even when it fails

  @rule-0620 @ears-ubiquitous
  Rule: Tutors shall run every Playwright suite with no retries, so that a test which passes only on a second attempt fails.

    Scenario: No Playwright configuration retries a failed test
      Given the repository's Playwright configurations
      Then each of "src/apps/reader/playwright.config.ts", "src/apps/reader/playwright.static.config.ts", "src/apps/catalogue/playwright.config.ts", "src/apps/live/playwright.config.ts", "src/apps/validator/playwright.config.ts" and "tools/config/playwright.e2e-stack.config.ts" shall set retries to 0

  @rule-0941 @ears-optional
  Rule: Where the SONAR_TOKEN secret is set, tutors shall analyse main with SonarCloud every Saturday, with the unit tests' LCOV coverage and with test code classified as tests.

    @active
    Scenario: With the secret, SonarCloud analyses main every Saturday with coverage
      Given the SonarCloud workflow
      Then it runs on a push to main, a pull request to main, "43 4 * * 6" and by hand
      And its analysis job runs "pnpm exec vitest run --coverage" before the SonarCloud scan, pinned by commit SHA
      And the SonarCloud settings read the coverage from "coverage/lcov.info", which the coverage run writes
      And the SonarCloud settings classify "tests/bdd/steps/developer/test-quality-ratchets.steps.ts" and "src/apps/reader/tests/e2e/reading.spec.ts" as tests, not sources

    @inactive
    Scenario: Without the secret, the run gives a notice and fails nothing
      Given the SonarCloud workflow
      Then its token job reads the token from the SONAR_TOKEN secret
      And with no token it gives a notice that names Automatic Analysis and skips the analysis job
      And CI success does not need the SonarCloud analysis
