@developer
Feature: Tutors Live counts a bounded number of watchers per feed
  As a maintainer of Tutors
  I want the watchers that count toward the cost of a Live publish bounded per feed
  So that the day's Live budget reflects the feed's audience within a known limit

  operate/supabase/migrations/20261217000100_cap_live_watchers_per_topic.sql. The scenarios run the migrations on
  PGlite (Postgres in process) holding the Supabase baseline and the legacy tables, and call realtime_watch and
  realtime_claim_live_publish as the database functions they are.

  @rule-0898 @ears-ubiquitous
  Rule: Tutors shall count at most the configured number of Live watchers of a feed, 50 unless an operator sets another, toward the cost of publishing to that feed.

    Scenario: Watchers beyond the cap are not counted
      Given a database with every migration applied
      When 55 different watchers report watching the feed of "web-dev-101"
      Then 50 watchers of "web-dev-101" are recorded
      And a publish to "web-dev-101" is charged 51 messages

    Scenario: A counted watcher keeps refreshing at the cap
      Given a database with every migration applied
      And 50 different watchers report watching the feed of "web-dev-101"
      When the first of them reports again
      Then 50 watchers of "web-dev-101" are recorded
      And the first watcher of "web-dev-101" was seen just now

    Scenario: An operator raises the cap
      Given a database with every migration applied
      And an operator sets the cap to 60 watchers
      When 55 different watchers report watching the feed of "web-dev-101"
      Then 55 watchers of "web-dev-101" are recorded
