@developer
Feature: Only the reader's server claims Tutors Live's Realtime budget
  As a maintainer of Tutors
  I want the Live budget claim callable only with the reader's server key
  So that the key every page ships cannot spend the day's Live budget

  operate/supabase/migrations/20261216000100_revoke_anon_live_budget_claim.sql narrows realtime_claim_live_publish,
  which 20261016_realtime_live_budget.sql granted to anon and authenticated, to service_role. The scenarios run on
  PGlite (Postgres in process) holding the Supabase baseline, the legacy tables and Supabase's default grants
  (tests/data/anon-access/supabase-defaults.sql), and call each function as each role inside a transaction that is
  rolled back.

  @rule-0892 @ears-ubiquitous
  Rule: Tutors shall let service_role, and neither anon nor authenticated, call the Live budget claim, while the Live watcher report stays callable with the anon key.

    Scenario: The anon key can claim the budget before the migration and not after
      Given a database with every migration before the Live budget claim is narrowed
      Then anon and authenticated can call the Live budget claim
      When the migration that narrows the Live budget claim is applied
      Then anon and authenticated cannot call the Live budget claim
      And service_role can call the Live budget claim
      And anon can report a Live watcher

    Scenario: The migration runs a second time without an error
      Given a database with every migration applied
      When the migration that narrows the Live budget claim is applied again
      Then anon and authenticated cannot call the Live budget claim
      And service_role can call the Live budget claim
