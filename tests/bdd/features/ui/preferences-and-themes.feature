@ui @reader
Feature: Preferences and themes
  As a student
  I want to choose how the reader looks
  So that it is comfortable and readable for me

  Each scenario is proved by the Playwright test with the same title, tagged with the Rule id,
  in src/apps/reader/tests/e2e. `pnpm test:ears:audit` fails if a scenario has no such test.

  @rule-0037 @ears-ubiquitous
  Rule: The reader shall offer theme, appearance and language choices in a Preferences menu drawn above every other page element.

    Scenario: Preferences menu offers its choices above the page
      When a student opens Preferences
      Then it offers 9 themes, Light and Dark and 7 languages, and no density or card style
      And on a phone its first row is not covered by the header

  @rule-0038 @ears-event-driven
  Rule: When a student chooses a theme and an appearance, the reader shall apply them with body and label text contrast of at least 4.5 to 1.

    Scenario: Every theme is readable in both appearances
      When a student chooses each theme in Light and in Dark
      Then body text and preference labels have contrast of at least 4.5 to 1
      And the menu stays attached below the header

  @rule-0039 @ears-event-driven
  Rule: When a student reloads the reader, the reader shall keep the theme the student chose.

    Scenario: Dyslexia theme survives a reload
      Given a student has chosen the Dyslexia theme
      When the student reloads a note
      Then the page uses OpenDyslexic at 20 pixels with 37 pixel lines

  @rule-0956 @ears-event-driven
  Rule: When a student chooses the Festive theme, the reader shall let snow fall behind the page's content until the student chooses another theme.

    Scenario: Snow falls behind the page in the Festive theme
      Given a student has chosen the Festive theme
      Then snow falls down the page behind its text and links
      And it still falls after a reload
      And it is gone once the student chooses another theme

  @rule-0957 @ears-event-driven
  Rule: When a student whose device asks for reduced motion chooses the Festive theme, the reader shall apply its colours without snow.

    Scenario: No snow for a student who asks for reduced motion
      Given a student's device asks for reduced motion
      When the student chooses the Festive theme
      Then the page takes the Festive colours and no snow is shown

  @rule-0864 @ears-event-driven
  Rule: When a student chooses French, the reader shall show the skip link, the course tree, the wall links on the Resources page, a note's contents heading and the error page in French.

    Scenario: Skip link and course tree in French
      Given a student has chosen French
      When the student opens the course tree on a course page
      Then the skip link reads "Aller au contenu"
      And the tree's overview link, heading and name are in French

    Scenario: Wall links on the Resources page in French
      Given a student has chosen French
      When the student opens the walls on the Resources page
      Then each wall link is in French

    Scenario: A note's contents heading in French
      Given a student has chosen French
      When the student opens a note with a table of contents
      Then the contents heading reads "Sur cette page"

    Scenario: Error page in French
      Given a student has chosen French
      When the student opens a course that does not exist
      Then the error page's heading, guidance and links are in French
