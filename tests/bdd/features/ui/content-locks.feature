@ui @reader
Feature: Content locks
  As a lecturer
  I want to lock resources until students should open them
  So that students cannot open them early, and only see them coming if I choose

  Each scenario is proved by the Playwright test with the same title, tagged with the Rule id,
  in src/apps/reader/tests/e2e. `pnpm test:ears:audit` fails if a scenario has no such test.

  @rule-0052 @ears-state-driven
  Rule: While a resource is locked, the reader shall leave it out of a student's cards, course tree, search results and LLM export.

    @active
    Scenario: Locked resource is hidden from a student's cards
      Given the lecturer has locked a topic of an enrolled course
      When a student opens the course
      Then that topic has no card, and the topic count leaves it out

    @active
    Scenario: Locked resource is left out of the course tree
      Given the lecturer has locked a topic of an enrolled course
      When a student opens the course tree
      Then that topic is not in the tree

    @active
    Scenario: Locked resource is left out of search results
      Given the lecturer has locked a topic of an enrolled course
      When a student searches for a word that only that topic's talk contains
      Then neither the search dialog nor the search page lists it
      And a lecturer's search still finds it

    @active
    Scenario: Locked resource is left out of the LLM export
      Given the lecturer has locked a topic of an enrolled course
      When a student opens the course's LLM version
      Then that topic is not listed

    @inactive
    Scenario: Unlocked card opens for a student
      Given a signed-in student is viewing a topic with nothing locked
      Then every card is in full colour and links to its resource

  @rule-0053 @ears-event-driven
  Rule: When a lecturer locks a resource from Educator Control, the reader shall grey out its card and offer an Unlock button on it.

    Scenario: Locking greys the card out and Unlock restores it
      Given a lecturer is viewing a topic
      When the lecturer locks one of its resources in the Content Locks tab
      Then that card is greyed out with an "Unlock" button
      And selecting "Unlock" returns the card to full colour

  @rule-0054 @ears-optional
  Rule: Where a lecturer has chosen to show locked content to students, the reader shall show each locked card to a student greyed out, labelled "Locked" and without a link.

    @active
    Scenario: Locked card is greyed out for a student
      Given the lecturer has locked a topic and turned on "Show locked content to students"
      When a student opens the course
      Then that card is greyed out, labelled "Locked", and has no link to open

    @inactive
    Scenario: Without the setting a locked card stays hidden
      Given the lecturer has locked a topic and left "Show locked content to students" off
      When a student opens the course
      Then that topic has no card

  @rule-0963 @ears-state-driven
  Rule: While an educator is choosing a release time in Educator Control, the reader shall label the time as UTC and show the same moment in the educator's own time zone.

    @active
    Scenario: The release form converts UTC to the lecturer's time
      Given a lecturer whose computer is set to New York time
      When the lecturer opens "Schedule release" for a topic and enters 5 July 2027 at 09:00
      Then the field is labelled as UTC
      And the form shows 05:00 on 5 July 2027 as the time in New York

    @inactive
    Scenario: No release form until the lecturer asks for one
      Given a lecturer has opened the Content Locks tab
      Then no release time is asked for

  @rule-0964 @ears-unwanted
  Rule: If the release time an educator enters is missing or has already passed, then the reader shall say so and leave the lock unchanged.

    Scenario: A release time in the past is refused
      Given a lecturer has opened "Schedule release" for a topic
      When the lecturer enters a time that has passed and saves it
      Then the form says the time has already passed in UTC
      And the topic is still unlocked

  @rule-0965 @ears-state-driven
  Rule: While a resource has a scheduled release, the reader shall show an educator when it opens in UTC and offer to change or remove the schedule.

    @active
    Scenario: A scheduled topic says when it opens
      Given a lecturer has scheduled a topic for 5 July 2027 at 09:00 UTC
      Then the topic is locked and its row says it opens at 09:00 UTC on 5 July 2027
      And the lecturer can change the time

    @inactive
    Scenario: Removing the schedule keeps the topic locked
      Given a lecturer has scheduled a topic
      When the lecturer selects "Remove schedule"
      Then the row no longer says when the topic opens
      And the topic is still locked
