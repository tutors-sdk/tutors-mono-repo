@shared @reader
Feature: Broken page reports are kept by the server
  As a lecturer
  I want the broken pages my students report kept in one list that only my course's educators can read
  So that I can fix them, and no student is named for reporting one

  Background:
    Given "pf1" is published with "lecturer" as its educator

  @rule-0972 @ears-event-driven
  Rule: When a signed-in student notifies the lecturer of a broken page, the data API shall save its address, the page that linked to it and when it was reported, without saying who reported it.

    Scenario: Two students report the same page
      When "alice" reports "/note/pf1/topic-1/renamed" reached from "/note/pf1/topic-1/note-a"
      And "bob" reports "/note/pf1/topic-1/renamed" reached from "nowhere"
      Then the reader answers 204
      And "pf1" shall have 1 broken page, "/note/pf1/topic-1/renamed", linked from "/note/pf1/topic-1/note-a" and reported 2 times
      And nothing stored shall name "alice" or "bob"

  @rule-0973 @ears-unwanted
  Rule: If a broken page report comes from someone the course does not admit, or is malformed, then the data API shall refuse it without writing to the database.

    Scenario Outline: A report that is refused
      Given <course>
      When "<login>" reports "<address>" for "<id>"
      Then the reader answers <status>
      And no broken page shall have been saved

      Examples:
        | course                         | login  | id      | address                | status |
        | the course admits everyone     | nobody | pf1     | /note/pf1/renamed      | 401    |
        | the course admits only "alice" | bob    | pf1     | /note/pf1/renamed      | 403    |
        | the course admits everyone     | alice  | missing | /note/missing/renamed  | 404    |
        | the course admits everyone     | alice  | pf1     | https://evil.example/x | 400    |
        | the course admits everyone     | alice  | pf1     | //evil.example/x       | 400    |

  @rule-0977 @ears-unwanted
  Rule: If a student sends more than ten broken page reports in a minute, then the data API shall refuse the rest with 429 and say when to try again.

    Scenario: The eleventh report in a minute
      When "alice" reports 11 different pages
      Then the reader answers 429
      And the answer shall say how many seconds to wait
      And "pf1" shall have 10 broken pages

  @rule-0974 @ears-unwanted
  Rule: If someone who is not an educator of the course asks to list or remove its broken pages, then the data API shall refuse and leave the list unchanged.

    Scenario Outline: A student cannot read or change the list
      Given "alice" has reported "/note/pf1/topic-1/renamed"
      When "<login>" asks to <action> the broken pages of "pf1"
      Then the reader answers <status>
      And "pf1" shall have 1 broken pages

      Examples:
        | login  | action | status |
        | nobody | list   | 401    |
        | alice  | list   | 403    |
        | nobody | remove | 401    |
        | alice  | remove | 403    |

  @rule-0975 @ears-event-driven
  Rule: When an educator marks a broken page as fixed, the data API shall remove it from the course's list and leave the course's other broken pages in it.

    Scenario: One of two is fixed
      Given "alice" has reported "/note/pf1/topic-1/renamed"
      And "alice" has reported "/note/pf1/topic-1/gone"
      When "lecturer" marks "/note/pf1/topic-1/renamed" as fixed
      And "lecturer" asks to list the broken pages of "pf1"
      Then the answer shall list only "/note/pf1/topic-1/gone"

  @rule-0978 @ears-ubiquitous
  Rule: Tutors shall keep at most 200 broken pages for a course, count repeated reports of a page in one row, and let nobody holding the public key read or write them.

    Scenario: The list fills up
      Given a database with every migration applied
      When 201 different pages of "pf1" are reported to the database
      Then the database shall hold 200 broken pages for "pf1" and have refused the last
      And a page already in the list can still be reported again
      And another course's page can still be reported
      And neither anon nor authenticated can read or report broken pages
