@live
Feature: Only the reader's server publishes to Tutors Live
  As a lecturer watching Tutors Live
  I want the activity I see to come from the reader's server
  So that nobody can show me activity that never happened

  Tutors Live joins private Realtime channels, and the reader's server publishes to them. Supabase checks a private
  channel against the policies on realtime.messages, which
  operate/supabase/migrations/20261218000100_live_topics_receive_only.sql sets. A public channel of the same name is a
  different channel to the broker. The first Rule runs on PGlite (Postgres in process); the whiteboard's rooms
  (wb:<room>) are not covered here.

  @rule-1020 @ears-ubiquitous
  Rule: The data API shall let the public key receive on Tutors Live's topics and refuse what it sends there.

    Scenario Outline: The public key on a topic
      Given a database with every migration applied
      Then as <role> receiving on "<topic>" is <receive> and sending is <send>

      Examples:
        | role          | topic                    | receive | send    |
        | anon          | web-dev-101              | allowed | refused |
        | anon          | tutors-all-course-access | allowed | refused |
        | authenticated | web-dev-101              | allowed | refused |
        | anon          | wb:room-1                | refused | refused |
        | service_role  | web-dev-101              | allowed | allowed |

  @rule-1021 @ears-unwanted
  Rule: If an event is broadcast on a Tutors Live topic by anyone but the reader's server, then the live dashboard shall show nothing of it.

    Scenario: A forged event on the public channel of the same name
      Given Tutors Live is showing the platform feed
      When a forged activity event naming "Mallory" is broadcast on the public channel of that topic
      Then Tutors Live lists nobody

    Scenario: Publishing and joining both ask for a private channel
      Given the Supabase client the apps use
      When it publishes an event and joins a topic
      Then the publish request and the join both say private
