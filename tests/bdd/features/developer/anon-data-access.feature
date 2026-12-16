@developer
Feature: The anon key reaches only public data in the database
  As a maintainer of Tutors
  I want the migrations to remove the database access the browser no longer uses
  So that the key every page ships cannot read a student's data or write anything

  operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql is the contract step of docs/guides/SERVER-WRITES.md.
  The scenarios run it on PGlite (Postgres in process) after the Supabase baseline, the legacy tables and the
  migrations before it, with tests/data/anon-access: Supabase's default grants (supabase-defaults.sql), the access an
  upgraded database may still hold (legacy-access.sql) and probes that try every read, write and function call as
  anon, authenticated and service_role inside a transaction that is rolled back (probe.sql). Every row is made up.
  authenticated is probed like anon: the apps sign in with Better Auth, so no trusted caller holds that role.

  @rule-0880 @ears-event-driven
  Rule: When the migrations are applied to a database holding the old anon access, tutors shall refuse anon and authenticated every read of a personal table, every write to the tables the revocation covers and every call of the student-counter functions.

    Scenario: The old access lets anon in before the revocation and not after
      Given an upgraded database holding the old anon access and every migration before the revocation
      Then anon can read every covered table, insert into and update every one but whiteboard_scenes, and call every student-counter function
      And authenticated can write content locks and whiteboard scenes
      When the revocation migration is applied
      Then anon and authenticated can read only the course catalogue, shared presence and content locks
      And anon and authenticated can write nothing and call no student-counter function
      And no policy on a covered table lets anon, authenticated or PUBLIC write or read personal rows

    Scenario Outline: Each revoke is needed
      Given an upgraded database holding the old anon access and every migration before the revocation
      When the revocation migration is applied without "<statement>" and without its own checks
      Then the database is left with access the revocation removes

      Examples:
        | statement                                                                        |
        | EXECUTE format('DROP POLICY %I ON %s', pol.policyname, relation);                |
        | EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC', relation);       |
        | EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM %I', relation, role_name); |
        | EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn.signature);           |
        | EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', fn.signature, role_name);    |

  @rule-0881 @ears-ubiquitous
  Rule: Tutors shall keep the anon reads of the course catalogue, shared presence and content locks, and every privilege of service_role on the tables and functions the revocation covers.

    Scenario: Public reads and the server's key survive the revocation
      Given an upgraded database holding the old anon access and every migration before the revocation
      When the revocation migration is applied
      Then anon can read "tutors-connect-courses", "tutors-connect-latest" and "tutors_content_locks"
      And service_role can read and write every covered table and call every student-counter function

  @rule-0882 @ears-ubiquitous
  Rule: Tutors shall give a fresh database and an upgraded database the same grants and policies for anon, authenticated, service_role and PUBLIC on the tables and functions the revocation covers.

    Scenario Outline: A fresh install ends where an upgrade does
      Given an upgraded database holding the old anon access and every migration before the revocation
      And the revocation migration is applied
      When a fresh database is built with the content-lock script <order> the migrations
      Then both databases have the same grants and policies
      And anon and authenticated reach the same tables in both

      Examples:
        | order  |
        | before |
        | after  |

    Scenario: The content-lock script leaves an installed table alone
      Given an upgraded database holding the old anon access and every migration before the revocation
      When the content-lock script is run on it
      Then its grants and policies are unchanged

  @rule-0883 @ears-event-driven
  Rule: When the revocation migration runs a second time or on a database without the tables it covers, tutors shall complete it without an error and leave the grants and policies unchanged.

    Scenario: A second run changes nothing
      Given an upgraded database holding the old anon access and every migration before the revocation
      And the revocation migration is applied
      When the revocation migration is applied again
      Then it completes and the grants and policies are unchanged

    Scenario: A database without the covered tables
      Given a database holding only the Supabase baseline
      When the revocation migration is applied
      Then it completes without an error

  @rule-0884 @ears-unwanted
  Rule: If the revocation migration cannot remove every privilege it covers while keeping the public reads, then tutors shall fail the whole migration and leave every grant and policy as it was.

    Scenario: A privilege granted by another role
      Given an upgraded database holding the old anon access and every migration before the revocation
      And another role has granted anon insert on "calendar"
      When the revocation migration is applied
      Then it fails naming "anon" and "calendar"
      And the grants and policies are as they were before it ran

    Scenario: A public table readable only through a policy that also allows writes
      Given an upgraded database holding the old anon access and every migration before the revocation
      And "tutors-connect-courses" is readable by anon only through a policy for every command
      When the revocation migration is applied
      Then it fails naming "tutors-connect-courses"
      And the grants and policies are as they were before it ran
