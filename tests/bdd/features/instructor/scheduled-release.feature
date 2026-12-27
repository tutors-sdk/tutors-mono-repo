@instructor @reader
Feature: Scheduled release of locked content
  As an educator
  I want a locked resource to open for students at a time I choose
  So that I need not be at a computer to unlock it

  Release times are UTC everywhere they are entered, sent and stored. What Educator Control shows while a time
  is being chosen is in tests/bdd/features/ui/content-locks.feature (Rules 0963-0965).

  Background:
    Given "pf1" publishes an enrollment with "lecturer" as educator
    And the time is "2027-01-04T08:00:00.000Z"

  @rule-0960 @ears-event-driven
  Rule: When a course educator schedules a resource's release, the data API shall save the resource as locked with its release time in UTC.

    Scenario: Scheduling a topic locks it until the release time
      When the educator schedules "/topic/pf1/topic-05" for "2027-01-11T09:00:00.000Z"
      Then the database shall hold "/topic/pf1/topic-05" as locked with release time "2027-01-11T09:00:00.000Z"
      And Educator Control shall show "/topic/pf1/topic-05" as locked with release time "2027-01-11T09:00:00.000Z"

    Scenario: Locking by hand clears the schedule
      Given the educator has scheduled "/topic/pf1/topic-05" for "2027-01-11T09:00:00.000Z"
      When the educator locks "/topic/pf1/topic-05" by hand
      Then the database shall hold "/topic/pf1/topic-05" as locked with no release time
      And Educator Control shall show "/topic/pf1/topic-05" as locked with no release time

    Scenario: A schedule the server does not save is put back
      Given the database is unavailable
      When the educator schedules "/topic/pf1/topic-05" for "2027-01-11T09:00:00.000Z"
      Then Educator Control shall show "/topic/pf1/topic-05" as unlocked with no release time

  @rule-0961 @ears-unwanted
  Rule: If a release time is not a UTC date and time or comes with an unlock, then the data API shall refuse the change without writing to the database.

    Scenario Outline: A release time the server cannot keep is refused
      When "lecturer" sends "<locked>" for "/topic/pf1/topic-05" with release time "<release time>"
      Then the change shall fail with status 400
      And no lock shall have been written

      Examples:
        | locked   | release time              |
        | locked   | next Monday               |
        | locked   | 2027-01-11T09:00          |
        | locked   | 2027-01-11T09:00:00+01:00 |
        | unlocked | 2027-01-11T09:00:00Z      |

  @rule-0962 @ears-event-driven
  Rule: When a locked resource's release time arrives, the reader shall unlock the resource for students.

    Scenario: A course already open unlocks at the release time
      Given the database holds "/topic/pf1/topic-05" as locked with release time "2027-01-11T09:00:00.000Z"
      When a student opens the course
      Then "/topic/pf1/topic-05" shall be locked
      When the time reaches "2027-01-11T08:59:59.000Z"
      Then "/topic/pf1/topic-05" shall still be locked
      When the release time arrives at "2027-01-11T09:00:00.000Z"
      Then "/topic/pf1/topic-05" shall be unlocked

    Scenario: A course opened after the release time shows the resource unlocked
      Given the database holds "/topic/pf1/topic-05" as locked with release time "2027-01-04T07:59:00.000Z"
      When a student opens the course
      Then "/topic/pf1/topic-05" shall be unlocked

    Scenario: A lock with no release time stays locked
      Given the database holds "/topic/pf1/topic-05" as locked with no release time
      When a student opens the course
      And the time reaches "2028-01-01T00:00:00.000Z"
      Then "/topic/pf1/topic-05" shall be locked

    Scenario: A lock put back by hand after its release stays locked
      Given the database holds "/topic/pf1/topic-05" as locked with release time "2027-01-04T07:59:00.000Z"
      When the educator locks "/topic/pf1/topic-05" by hand
      And a student opens the course
      Then "/topic/pf1/topic-05" shall be locked
