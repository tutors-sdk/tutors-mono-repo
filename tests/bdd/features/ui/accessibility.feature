@ui @reader
Feature: Accessibility
  As a student who uses assistive technology
  I want every reader page to meet WCAG 2.1 AA
  So that I can use Tutors on equal terms

  Each scenario is proved by the Playwright test with the same title, tagged with the Rule id,
  in src/apps/reader/tests/e2e. `pnpm test:ears:audit` fails if a scenario has no such test.

  @rule-0051 @ears-ubiquitous
  Rule: The reader shall show course pages with no critical or serious WCAG 2.1 AA violations in either appearance.

    Scenario: Course page has no serious violations in light appearance
      When axe audits the Reference Course in Light
      Then it reports no critical or serious violation

    Scenario: Course page has no serious violations in dark appearance
      When axe audits the Reference Course in Dark
      Then it reports no critical or serious violation

    Scenario: Note in the Dyslexia theme has no serious violations
      When axe audits a note in the Dyslexia theme
      Then it reports no critical or serious violation

    Scenario: Topic page has no serious violations
      When axe audits a topic of the Reference Course
      Then it reports no critical or serious violation

    Scenario: Second screen has no serious violations
      When axe audits a talk on a student's second screen, with its list open
      Then it reports no critical or serious violation

  @rule-0216 @ears-ubiquitous
  Rule: The reader shall show the sign-in page with no critical or serious WCAG 2.1 AA violations.

    Scenario: Sign-in page has no serious violations
      When axe audits the sign-in page
      Then it reports no critical or serious violation

  @rule-0170 @ears-ubiquitous
  Rule: The reader shall give every named landmark on a page an accessible name that no other landmark on that page has.

    Scenario: Lab page landmarks have distinct names on a desktop
      When a student opens a lab step in a window 1440 pixels wide
      Then no two landmarks on the page share an accessible name
      And the course navigation holds the list of steps named "Steps"
      And the pager is a navigation landmark named "Previous and next step"

    Scenario: Lab page landmarks have distinct names on a phone
      When a student opens a lab step in a window 390 pixels wide
      And the student expands the list of steps above the step
      Then no two landmarks on the page share an accessible name
      And the pager is a navigation landmark named "Previous and next step"

  @rule-0171 @ears-ubiquitous
  Rule: The reader shall show its site footer, with the Tutors version link, as a contentinfo landmark named "Site footer" outside the main landmark.

    Scenario: Course page footer is a landmark outside the main content
      When a student opens the Reference Course
      Then a contentinfo landmark named "Site footer" holds the Tutors version link
      And the main landmark does not hold the Tutors version link

  @rule-0172 @ears-event-driven
  Rule: When a student opens course search, the reader shall name the list of results "Search results", apart from the search dialog and the button that opened it.

    Scenario: Search result list is named apart from the dialog
      When a student opens search from the header of the Reference Course
      Then the dialog is named "Search this course"
      And its list of results is named "Search results"

  @rule-0861 @ears-ubiquitous
  Rule: The reader shall begin the accessible name of each course tree unit with the title and count drawn on it.

    Scenario: Course tree units are named by what they show
      When a student opens the course tree
      Then each unit's accessible name starts with its title and its count
      And axe finds no label-content-name-mismatch in the tree

  @rule-0953 @ears-ubiquitous
  Rule: The reader shall name the View Online button with the words and the count drawn on it.

    Scenario: View Online button is named by what it shows
      Given one student is online in the course
      When a signed-in student opens the course
      Then the button is named "View Online 1"
      And axe finds no label-content-name-mismatch in the course navigation

  @rule-0862 @ears-ubiquitous
  Rule: The reader shall step the headings of the wall and Resources pages down one level at a time.

    Scenario: Wall page headings go down one level at a time
      When a student opens the labs wall
      Then axe finds no heading-order violation

    Scenario: Resources page headings go down one level at a time
      When a student opens the Resources page
      Then axe finds no heading-order violation
