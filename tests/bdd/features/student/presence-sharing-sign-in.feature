@student
Feature: A student's presence is shared only once they choose to share it
  As a student
  I want the reader to share nothing about me until I turn on sharing my presence, and nothing once I turn it off
  So that classmates and the live dashboard see only activity I chose to share

  The reader keeps the student's choice in the browser (tutors-consent:<login>, the key the privacy choices of
  PR #152 use) and the setting with the student's profile (online_status in tutors-connect-users). Sharing is
  off until the student turns it on from the profile menu; a profile that says "online" because an earlier
  release shared by default does not turn it on.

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
      Given "Alice" turned on sharing their presence in this browser
      When "Alice" signs in and opens lab 1 of the course before her setting has loaded
      And "Alice" opens lab 2 of the course
      Then the activity of "Alice" on lab 2 is stored and sent to the reader's server
      And the setting stored with the profile of "Alice" is "online"

  @rule-0897 @ears-event-driven
  Rule: When a student signs in, the reader shall keep sharing their presence off if the setting stored with the student's profile says they turned it off elsewhere.

    Scenario: Sharing turned off elsewhere stays off in a browser where it was on
      Given "Alice" turned on sharing their presence in this browser
      And "Alice" turned off sharing their presence in another browser
      When "Alice" signs in and opens lab 1 of the course
      Then none of the activity of "Alice" is stored, sent to the reader's server or broadcast
      And sharing stays off for "Alice"

  @rule-0919 @ears-state-driven
  Rule: While a signed-in student has not turned on sharing their presence in this browser, the reader shall report none of their activity.

    @active
    Scenario: A student who has never chosen shares nothing, whatever an earlier release stored
      Given "Alice" has never chosen whether to share their presence in this browser
      And an earlier release stored the setting of "Alice" as "online"
      When "Alice" signs in and opens lab 1 of the course
      Then none of the activity of "Alice" is stored, sent to the reader's server or broadcast
      And sharing stays off for "Alice"
      And the setting stored with the profile of "Alice" is "online"

    @inactive
    Scenario: A student who turns sharing on is reported from then on
      Given "Alice" has never chosen whether to share their presence in this browser
      When "Alice" signs in and opens lab 1 of the course
      And "Alice" turns on sharing their presence from the profile menu
      And "Alice" opens lab 2 of the course
      Then the activity of "Alice" on lab 2 is stored and sent to the reader's server
      And the setting stored with the profile of "Alice" is "online"
