-- What a Supabase project has that tests/data/schema/supabase-baseline.sql leaves out, and that the anon-access
-- scenarios need (tests/bdd/features/developer/anon-data-access.feature). Applied after supabase-baseline.sql and
-- supabase-legacy-tables.sql, before anything else, in a fresh database and in an upgraded one alike.
--
-- Supabase grants every new table, function and sequence in public to anon, authenticated and service_role, so a
-- table is closed by Row-Level Security and by revoking those grants, never by their absence. The three tables
-- production has that supabase-legacy-tables.sql leaves out are added here with the columns the probes use.

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;

-- auth.role() as Supabase defines it, close enough for the old whiteboard policy to parse and apply.
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public."tutors-connect-profiles" (
  "tutorId" text PRIMARY KEY,
  profile jsonb
);

CREATE TABLE IF NOT EXISTS public.assignments (
  id bigint PRIMARY KEY,
  courseid text,
  name text,
  url text,
  due_date timestamptz,
  opened_date timestamptz,
  last_synced_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.assignments_submissions (
  id bigint PRIMARY KEY,
  "assignmentId" bigint,
  external_userid text,
  status text,
  last_synced_at timestamptz
);

-- Realtime Authorization: Supabase sets the topic, then tries a SELECT (to receive) or an INSERT (to send) on
-- realtime.messages as the client's role. The table has Row-Level Security on and starts with no policy.
CREATE SCHEMA IF NOT EXISTS realtime;
CREATE TABLE IF NOT EXISTS realtime.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL,
  extension text NOT NULL,
  payload jsonb,
  event text,
  private boolean DEFAULT false
);
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('realtime.topic', true), '')::text $$;
GRANT USAGE ON SCHEMA realtime TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON realtime.messages TO anon, authenticated, service_role;
