-- Tutors Live's Realtime topics: the public key may receive on them and may not send.
--
-- The reader's server publishes activity and Tutors Live receives it, both on private channels. Supabase checks a
-- private channel against the policies on realtime.messages: SELECT to receive, INSERT to send. This adds the one
-- policy Live needs. There is none for INSERT, so a browser cannot send; the server's service_role key bypasses
-- Row-Level Security.
--
-- Topics that start with wb: are whiteboard rooms. They stay on public channels for now and get no policy here
-- (docs/ARCHITECTURE.md, "Realtime: the port and its adapter").
--
-- Expand only: the previous release uses public channels, which no policy touches. Apply it before the release:
-- Tutors Live cannot join a private channel without it. Guarded, because the release harness has no realtime schema.
DO $$
DECLARE role_name text;
BEGIN
  IF to_regclass('realtime.messages') IS NULL THEN
    RETURN;
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name)
      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'tutors_live_receive_' || role_name) THEN
      EXECUTE format(
        'CREATE POLICY %I ON realtime.messages FOR SELECT TO %I USING (extension = ''broadcast'' AND realtime.topic() NOT LIKE ''wb:%%'')',
        'tutors_live_receive_' || role_name, role_name
      );
    END IF;
  END LOOP;
END $$;
