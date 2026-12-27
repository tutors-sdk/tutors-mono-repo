@student
Feature: Second screen
  As a student with two monitors
  I want the talk on one while I work through the lab on the other
  So that I do not keep switching between them

  Two reader windows in one browser: the main window, where the student works, and the second screen, which shows what
  goes with it (issue #784). A lecturer can pair a lab, or its steps, with a talk, note or video of the same topic by
  naming its folder under secondScreen: in the front matter of the lab's first step.

  Background:
    Given a topic with a lab "book-a", and a talk "talk-1" and a note "note-1" beside it

  @rule-0980 @ears-event-driven
  Rule: When a student opens the second screen from a lab, the reader shall show in a second window what the lecturer paired with the lab, or else the only talk in the lab's own folder.

    Scenario: The only talk beside the lab
      When the student opens the second screen from the lab
      Then a second window shall show "/talk/paired/topic-01/unit-1/talk-1"

    Scenario: The note the lecturer paired with the lab
      Given the lab's first step says "secondScreen: note-1"
      When the student opens the second screen from the lab
      Then a second window shall show "/note/paired/topic-01/unit-1/note-1"

  @rule-0981 @ears-event-driven
  Rule: When the main window moves to another lab, the reader shall show on the second screen what goes with that lab.

    Scenario: The next lab's talk
      Given another lab "book-b" in a unit with its own talk "talk-b"
      And the student has the second screen open beside the lab "book-a"
      When the main window moves to the lab "book-b"
      Then the second window shall show "/talk/paired/topic-01/unit-4/talk-b"

    Scenario: What the student chose for a lab is shown when they come back to it
      Given another lab "book-b" in a unit with its own talk "talk-b"
      And the topic has two talks beside the lab "book-a"
      And the student has the second screen open beside the lab "book-a"
      When the student chooses "/note/paired/topic-01/unit-1/note-1" on the second screen
      And the main window moves to the lab "book-b" and back to "book-a"
      Then the second window shall show "/note/paired/topic-01/unit-1/note-1"

  @rule-0982 @ears-state-driven
  Rule: While the student keeps a page on the second screen, the reader shall leave the second screen on that page when the main window moves.

    @active
    Scenario: A kept page stays
      Given another lab "book-b" in a unit with its own talk "talk-b"
      And the student has the second screen open beside the lab "book-a"
      And the student keeps the page on the second screen
      When the main window moves to the lab "book-b"
      Then the second window shall show "/talk/paired/topic-01/unit-1/talk-1"

    @inactive
    Scenario: A page let go catches up with the main window
      Given another lab "book-b" in a unit with its own talk "talk-b"
      And the student has the second screen open beside the lab "book-a"
      And the student keeps the page on the second screen
      When the main window moves to the lab "book-b"
      And the student lets the page go
      Then the second window shall show "/talk/paired/topic-01/unit-4/talk-b"

  @rule-0983 @ears-unwanted
  Rule: If nothing goes with a lab by itself, then the reader shall list on the second screen the talks, notes and videos of the lab's topic that are open to the student.

    Scenario: Two talks beside the lab
      Given the topic has two talks beside the lab "book-a"
      When the student opens the second screen from the lab
      Then a second window shall show "/second-screen/paired/topic-01/unit-1/book-a"
      And its list shall start with "Talk one, Talk two, Note one"

    Scenario: A locked talk is not offered
      Given the topic has two talks beside the lab "book-a"
      And the lecturer has locked every talk and video of the topic
      When the student opens the second screen from the lab
      Then a second window shall show "/second-screen/paired/topic-01/unit-1/book-a"
      And its list shall be "Note one"

  @rule-0984 @ears-state-driven
  Rule: While the main window and the second screen are both in view, the reader shall record the student's time from the main window alone.

    @active
    Scenario: Both windows in view
      Given a signed-in student has a lab in the main window and a talk on the second screen
      When 60 seconds pass
      Then the main window shall be the one that records time
      And the second screen shall have recorded 0 periods of 30 seconds

    @inactive
    Scenario: The main window is minimised
      Given a signed-in student has a lab in the main window and a talk on the second screen
      When the student minimises the main window
      And 60 seconds pass
      Then the second screen shall have recorded 2 periods of 30 seconds

  @rule-0986 @ears-optional
  Rule: Where the browser can place windows and the student allows it, the reader shall fill the monitor the main window is not on with the second screen.

    @active
    Scenario: The student allows it
      Given the student has a laptop and a monitor, and lets the reader place windows
      When the student opens the second screen from the lab
      Then the second window shall fill the monitor

    @inactive
    Scenario: The student refuses
      Given the student has a laptop and a monitor, and does not let the reader place windows
      When the student opens the second screen from the lab
      Then a second window shall show "/talk/paired/topic-01/unit-1/talk-1"
      And the second window shall stay where the browser put it

  @rule-0987 @ears-event-driven
  Rule: When the main window moves to a lab step the lecturer paired, the reader shall show on the second screen what that step is paired with, at the slide the lecturer named.

    Scenario: A step paired with a slide
      Given the lab's first step pairs the step "Build" with "talk-1#12"
      And the student has the second screen open beside the lab "book-a"
      When the main window moves to the step "Build"
      Then the second window shall show "/talk/paired/topic-01/unit-1/talk-1#slide-12"

    Scenario: The next step is not paired
      Given the lab's first step pairs the step "Build" with "talk-1#12"
      And the student has the second screen open beside the lab "book-a"
      When the main window moves to the step "Build"
      And the main window moves to the step "Tidy Up"
      Then the second window shall show "/talk/paired/topic-01/unit-1/talk-1#slide-12"

  @rule-0990 @ears-event-driven
  Rule: When the main window closes, the reader shall make the second screen an ordinary reader window.

    Scenario: The main window is closed
      Given the student has the second screen open beside the lab "book-a"
      When the student closes the main window
      And 10 seconds pass
      Then the second window shall no longer follow

    Scenario: The main window is only reloaded
      Given the student has the second screen open beside the lab "book-a"
      When the student reloads the main window
      And 10 seconds pass
      Then the second window shall still follow

  @rule-0991 @ears-state-driven
  Rule: While a second screen follows a main window, the reader shall report the student's place to Tutors Live from the main window alone, and count no page load for a page the second screen followed to.

    @active
    Scenario: The second screen follows to a talk
      Given a signed-in student has a lab in the main window and a talk on the second screen
      Then the second screen shall have counted 0 page loads and reported 0 pages to Tutors Live

    @active
    Scenario: The student picks another page on the second screen
      Given a signed-in student has a lab in the main window and a talk on the second screen
      When the student opens a lab on the second screen
      Then the second screen shall have counted 1 page loads and reported 0 pages to Tutors Live

    @inactive
    Scenario: The main window has gone
      Given a signed-in student has a lab in the main window and a talk on the second screen
      When the student closes the main window
      And 10 seconds pass
      And the student opens a lab on the second screen
      Then the second screen shall have counted 1 page loads and reported 1 pages to Tutors Live
