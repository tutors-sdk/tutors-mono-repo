@ui @reader
Feature: Second screen window
  As a student with two monitors
  I want a second reader window that keeps up with the one I work in
  So that the slides I need are always beside the lab

  Each scenario is proved by the Playwright test with the same title, tagged with the Rule id,
  in src/apps/reader/tests/e2e/second-screen.spec.ts, with two real windows. What the second screen
  shows and whose time counts is in tests/bdd/features/student/second-screen.feature.

  @rule-0985 @ears-unwanted
  Rule: If the browser stops the second window from opening, then the reader shall say so beside the button, with a link to the page meant for the window.

    Scenario: The browser blocks the second window
      Given a browser that blocks new windows
      When the student presses "Open on second screen" on a lab
      Then the page says the browser stopped the window
      And its link leads to the talk beside the lab

  @rule-0988 @ears-event-driven
  Rule: When a talk's address ends in a slide number, such as "#slide-3", the reader shall open the talk on that slide, or on its last slide when it has fewer.

    Scenario: A Marp talk opens on the slide in its address
      When a student opens a Marp talk of 4 slides at "#slide-3", and then at "#slide-9"
      Then it shows slide 3, and then slide 4

    Scenario: A PDF talk opens on the slide in its address
      When a student opens a PDF talk of 3 pages at "#slide-2", and then at "#slide-9"
      Then the browser reader shows page 2, and then page 3

  @rule-0993 @ears-state-driven
  Rule: While a window is following as a second screen, the reader shall show in place of the course navigation a bar with the page's title, a button that keeps the page and a list of what else the topic has.

    @active
    Scenario: The second screen follows the lab and offers the rest of the topic
      Given a student has opened the second screen from a lab
      Then the second window has the bar, and no course navigation or breadcrumbs
      When the main window moves to a step paired with a slide, and on to the next lab
      Then the second window shows that slide, and then the next lab's talk
      When the student keeps the page and the main window moves on
      Then the second window stays, until the student lets the page go

    @inactive
    Scenario: The course navigation returns when the main window has closed
      Given a student has opened the second screen from a lab
      When the student closes the main window
      Then the second window has the course navigation and no bar
