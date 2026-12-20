@developer
Feature: Vendor portability ratchet
  As a maintainer moving Tutors off Netlify and Supabase
  I want every tie to a vendor in product code counted in a list that only shrinks
  So that each migration step shows as deleted lines and a new tie fails CI instead of creeping back in

  tools/scripts/checks/portability.ts (pnpm check:portability) counts netlify.app and tutors.dev literals,
  @supabase/supabase-js imports, PUBLIC_SUPABASE_ references, adapter-auto imports, src/apps/*/netlify.toml
  files and adapter-netlify dependencies in the src folders of every app and every workspace package, however deep. Tests, fixtures and
  comment lines are not product code. The baseline is tests/architecture/known-portability.txt (issue #345).
  This is the static half of P08 (no request to a supabase.co or netlify.app host); the release harness's
  network capture is the runtime half.

  @rule-0802 @ears-unwanted
  Rule: If product code holds a Netlify, Supabase or tutors.dev tie that the portability baseline does not list, then tutors shall fail the portability check and name the tie's kind and file.

    Scenario: A new netlify.app literal fails the check
      Given a portability baseline that lists no ties
      When the product file "src/apps/reader/src/lib/course.ts" reads a course from "https://demo.netlify.app/tutors.json"
      Then the portability check shall report the new tie "netlify.app: src/apps/reader/src/lib/course.ts #1"

    Scenario: Ties in tests and comments are not product code
      Given a portability baseline that lists no ties
      When the test file "src/apps/reader/src/lib/course.test.ts" reads a course from "https://demo.netlify.app/tutors.json"
      And the product file "src/apps/reader/src/lib/course.ts" names "https://demo.netlify.app" only in a comment
      Then the portability check shall pass

    Scenario: The repository matches its baseline and CI runs the check
      Given the repository's product code
      Then every vendor tie in it shall be listed in the portability baseline
      And the ties shall include "tutors.dev: src/platform/i18n/src/messages/en.ts #1" from a nested workspace package
      And the CI workflow shall run "pnpm check:portability"

  @rule-0803 @ears-unwanted
  Rule: If a tie that the portability baseline lists no longer occurs in product code, then tutors shall fail the portability check until the tie's line is deleted from the baseline.

    Scenario: A removed tie must be deleted from the baseline
      Given a portability baseline that lists "netlify.app: src/services/course/src/course/services/lo-tree.ts #1" and "netlify.app: src/services/course/src/course/services/lo-tree.ts #2"
      When the product file "src/services/course/src/course/services/lo-tree.ts" reads a course from "https://demo.netlify.app/tutors.json"
      Then the portability check shall report the stale tie "netlify.app: src/services/course/src/course/services/lo-tree.ts #2"
