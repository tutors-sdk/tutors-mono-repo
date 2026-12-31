@developer
Feature: The public key can store only so many error reports
  As a maintainer of Tutors
  I want what browsers write to app_errors bounded in number and size
  So that the key every page ships cannot fill the database

  Browsers insert their error reports with the anon key, with no sign-in. The trigger in
  operate/supabase/migrations/20261218000000_cap_app_errors_inserts.sql bounds them. The scenarios run on PGlite
  (Postgres in process) with every migration applied, and insert as the anon role.

  @rule-1018 @ears-unwanted
  Rule: If 500 rows of a level were stored in app_errors in the last hour, then the data API shall drop the next report of that level without an error.

    Scenario: A flood of errors stops at the cap, in one request or many
      Given a database with every migration applied
      When the anon key reports 700 errors in one request
      And the anon key reports 20 errors in one request
      Then app_errors holds 500 errors

    Scenario: A flood of warnings leaves room for errors
      Given a database with every migration applied
      When the anon key reports 700 warnings in one request
      And the anon key reports 20 errors in one request
      Then app_errors holds 20 errors

    Scenario: Backdated reports are counted too
      Given a database with every migration applied
      When the anon key reports 700 errors dated last year
      Then app_errors holds 500 errors

    Scenario: Reports are stored again an hour later
      Given a database with every migration applied
      And 500 errors were stored 61 minutes ago
      When the anon key reports 20 errors in one request
      Then app_errors holds 520 errors

  @rule-1019 @ears-event-driven
  Rule: When a browser reports an error, the data API shall store it with the time it arrived and with its long fields shortened.

    Scenario: A huge report is cut down
      Given a database with every migration applied
      When the anon key reports one error with a megabyte in every field, dated last year
      Then the stored row is under 10000 characters and dated today

    Scenario: An ordinary report is stored as it was sent
      Given a database with every migration applied
      When the anon key reports one ordinary error
      Then the stored row has every field as it was sent
