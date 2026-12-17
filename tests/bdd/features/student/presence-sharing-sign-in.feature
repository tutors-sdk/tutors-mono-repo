@student
Feature: A student's choice not to share presence holds from the moment they sign in
  As a student who has turned off sharing my presence
  I want the reader to share nothing about me from the first page I open after signing in
  So that classmates and the live dashboard never see activity I chose not to share

  The reader keeps the setting in the browser and with the student's profile (online_status "offline" in
  tutors-connect-users). Sharing is on for a student who has never turned it off.

  Background:
    Given the course "web-dev-101" is published with 2 labs
    And a live dashboard is watching the course and the platform feeds

  @rule-0896 @ears-unwanted
  Rule: If a student who has turned off sharing their presence signs in, then the reader shall report none of their activity while their setting loads.

    Scenario: The first page opened after sign-in is not shared
      Given "Alice" turned off sharing their presence in this browser
      When "Alice" signs in and opens lab 1 of the course before her setting has loaded
      Then none of the activity of "Alice" is stored, sent to the reader's server or broadcast
      And sharing stays off for "Alice"

    Scenario: A student who shares is reported once their setting has loaded
      Given "Alice" has never turned off sharing their presence
      When "Alice" signs in and opens lab 1 of the course before her setting has loaded
      And "Alice" opens lab 2 of the course
      Then the activity of "Alice" on lab 2 is stored and sent to the reader's server
      And lab 1 has one page load and one presence report for "Alice"
      And the setting stored with the profile of "Alice" is to share

  @rule-0897 @ears-event-driven
  Rule: When a student signs in on a browser that holds no sharing setting, the reader shall use the setting stored with the student's profile.

    Scenario: Sharing turned off elsewhere stays off in a new browser
      Given "Alice" turned off sharing their presence in another browser
      When "Alice" signs in and opens lab 1 of the course
      Then none of the activity of "Alice" is stored, sent to the reader's server or broadcast
      And sharing stays off for "Alice"

    Scenario: Sharing left on stays on in a new browser
      Given "Alice" signed in on another browser and kept sharing her presence
      When "Alice" signs in and opens lab 1 of the course
      Then the activity of "Alice" on lab 1 is stored and sent to the reader's server
