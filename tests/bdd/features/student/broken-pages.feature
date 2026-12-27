@student @reader
Feature: Broken course pages
  As a student
  I want to be told when a course page does not exist, and to be able to tell my lecturer in one press
  So that broken links in a course get fixed

  The prompt is shown on the error page only, so it never interrupts a page that works.

  Background:
    Given the course "web-dev-101" has the note "/note/web-dev-101/topic-1/note-a" and the lab "/lab/web-dev-101/topic-1/book-a" with the step "Setup"
    And "lecturer" is an educator of the course

  @rule-0970 @ears-unwanted
  Rule: If the address of a course page matches nothing in the course, then the reader shall show the page not found error and name the course it belongs to.

    Scenario Outline: An address the course does not have
      When a student opens "<address>"
      Then the reader shall show a 404 error for the course "web-dev-101"

      Examples:
        | address                                  |
        | /note/web-dev-101/topic-1/renamed        |
        | /talk/web-dev-101/topic-1/renamed        |
        | /topic/web-dev-101/topic-9               |
        | /notebook/web-dev-101/topic-1/renamed    |
        | /lab/web-dev-101/topic-1/book-renamed    |
        | /lab/web-dev-101/topic-1/book-a/Renamed  |

    Scenario Outline: An address the course has still opens
      When a student opens "<address>"
      Then the reader shall show "<title>"

      Examples:
        | address                                             | title       |
        | /note/web-dev-101/topic-1/note-a                    | Note A      |
        | /note/web-dev-101.netlify.app/topic-1/note-a        | Note A      |
        | /note/web-dev-101/topic-1/my%20note                 | My note     |
        | /video/web-dev-101/topic-1/note-a/abc123?start=10   | Note A      |
        | /topic/web-dev-101/topic-1                          | Topic 1     |
        | /topic/web-dev-101                                  | Web Dev 101 |
        | /lab/web-dev-101/topic-1/book-a                     | Lab A       |
        | /lab/web-dev-101/topic-1/book-a/Setup               | Lab A       |

  @rule-0971 @ears-state-driven
  Rule: While a signed-in student is on the page not found error of a course that has an educator, the reader shall offer to notify the lecturer.

    @active
    Scenario: A student sends the broken address and the page that linked to it
      Given "student" is signed in
      When the error page is shown for "/note/web-dev-101/topic-1/renamed", reached from "/note/web-dev-101/topic-1/note-a"
      Then the page shall ask "Notify lecturer?"
      And nothing shall have been sent
      When the student selects "Notify lecturer"
      Then the reader shall send the course "web-dev-101", the address "/note/web-dev-101/topic-1/renamed" and the page "/note/web-dev-101/topic-1/note-a"
      And the page shall say "Your lecturer can now see that this page is broken."

    @active
    Scenario: A link that leaves the course's own addresses is offered for the course the student came from
      Given "student" is signed in
      When the error page is shown for "/topic-1/renamed" with no course, reached from "/note/web-dev-101/topic-1/note-a"
      Then the page shall ask "Notify lecturer?"

    @active
    Scenario: A report that does not reach the server can be sent again
      Given "student" is signed in
      And the server cannot be reached
      When the error page is shown for "/note/web-dev-101/topic-1/renamed", reached from "/note/web-dev-101/topic-1/note-a"
      And the student selects "Notify lecturer"
      Then the page shall say "That did not send."
      And the button "Notify lecturer" shall be ready to use again

    @inactive
    Scenario Outline: There is nobody to ask, or nobody to tell
      Given <visitor> is on the error page and the course has <educators>
      Then the page shall not ask "Notify lecturer?"

      Examples:
        | visitor               | educators    |
        | a signed-out visitor  | an educator  |
        | the course's educator | an educator  |
        | a signed-in student   | no educators |

    @inactive
    Scenario: An error other than page not found
      Given "student" is signed in
      When the error page is shown with status 500 for "/note/web-dev-101/topic-1/note-a"
      Then the page shall not ask "Notify lecturer?"

  @rule-0976 @ears-event-driven
  Rule: When an educator opens Broken Links in Educator Control, the reader shall list each reported address with the page that links to it, how often and when it was last reported.

    Scenario: The lecturer reads a report and marks it as fixed
      Given students reported "/note/web-dev-101/topic-1/renamed" 3 times from "/note/web-dev-101/topic-1/note-a"
      When the lecturer opens Broken Links
      Then the list shall link to "/note/web-dev-101/topic-1/renamed"
      And the list shall link to "/note/web-dev-101/topic-1/note-a" as "Note A"
      And the list shall show 3 reports
      When the lecturer selects "Mark as fixed"
      Then the reader shall ask the server to remove "/note/web-dev-101/topic-1/renamed"
      And the list shall say "No broken links reported."

    Scenario: A removal the server refuses keeps the report
      Given students reported "/note/web-dev-101/topic-1/renamed" 3 times from "/note/web-dev-101/topic-1/note-a"
      And the server cannot be reached
      When the lecturer opens Broken Links
      And the lecturer selects "Mark as fixed"
      Then the list shall say "Could not remove this."
      And the list shall link to "/note/web-dev-101/topic-1/renamed"
