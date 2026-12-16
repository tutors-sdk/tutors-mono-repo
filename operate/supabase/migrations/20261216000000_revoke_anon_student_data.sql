-- Revoke the anon access to student data, assignment rows, content-lock writes and the student-counter
-- functions (issue #321). This is the contract step for the server-side data routes of PR #320
-- (guides/SERVER-WRITES.md, "Release order"); it was written as supabase/contracts/revoke_anon_student_data.sql.
-- contract-for: v18.0.0
--
-- From v18.0.0 the browser reads and writes none of this with the anon key: writes and personal reads go
-- through the reader's /api routes, which use the service_role key. v17.1.0 already did the same in the
-- browser; v18.0.0 is the first release the changelog records with it. Browser tabs of earlier releases
-- that still write as anon must reload once this has run. Run it after the reader pods of the release that
-- carries it are serving, because the enrollment export of v18.0.0 still read calendar and
-- tutors-connect-users with the anon key on the server; that release moved it to the service_role key.
--
-- What it does, on each table below that exists:
--   * drops every permissive policy that lets anon, authenticated or PUBLIC insert, update or delete,
--     whatever its name (the anon_* policies of 20260924_enable_rls_public_tables.sql, the content_locks_*
--     policies of packages/svelte/utils/rbac/sql/002_content_locks.sql, and any installed by hand);
--     on a personal table also those that let them read;
--   * revokes every table privilege from anon, authenticated and PUBLIC (column grants go with them),
--     then grants SELECT back to anon and authenticated on the three public tables only;
--   * grants everything to service_role, which the reader's server uses;
--   * checks the effect: it raises, and so changes nothing, if anon or authenticated can still write,
--     can still read a personal table, or would lose the public read of a public table.
-- Kept: the catalogue (tutors-connect-courses), shared presence (tutors-connect-latest) and lock reads
-- (tutors_content_locks) stay readable with the anon key. authenticated is treated exactly like anon: the
-- apps sign in with Better Auth, so no trusted caller ever holds that role.
--
-- It also revokes EXECUTE on the four functions that take a student id from their caller
-- (get_count_learning_records, increment_calendar, record_page_view, record_heartbeat), whatever their
-- signatures, from anon, authenticated and PUBLIC, and grants it to service_role.
--
-- The tables predate supabase/migrations on production, so an absent table, function or role is skipped.
-- The whole file is one DO block: it applies completely or not at all, in any client, and a second run
-- changes nothing.
DO $$
DECLARE
  item record;
  pol record;
  fn record;
  relation text;
  role_name text;
  untrusted text[] := ARRAY(SELECT rolname::text FROM pg_roles WHERE rolname IN ('anon', 'authenticated') ORDER BY rolname);
  -- How pg_policies names the roles a policy applies to; "public" is PUBLIC, every role.
  untrusted_policy_roles name[] := ARRAY['anon', 'authenticated', 'public']::name[];
  could_read boolean;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('tutors-connect-users', false),
    ('tutors-connect-profiles', false),
    ('tutors-connect-latest', true),
    ('tutors-connect-courses', true),
    ('learning_records', false),
    ('calendar', false),
    ('assignments', false),
    ('assignments_submissions', false),
    ('tutors_content_locks', true),
    ('whiteboard_scenes', false)
  ) AS contract(table_name, public_read) LOOP
    relation := format('public.%I', item.table_name);
    IF to_regclass(relation) IS NULL THEN CONTINUE; END IF;

    could_read := EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = item.table_name AND permissive = 'PERMISSIVE'
        AND cmd IN ('SELECT', 'ALL') AND roles && ARRAY['anon', 'public']::name[]);

    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = item.table_name AND permissive = 'PERMISSIVE'
        AND roles && untrusted_policy_roles
        AND (cmd <> 'SELECT' OR NOT item.public_read)
    LOOP
      EXECUTE format('DROP POLICY %I ON %s', pol.policyname, relation);
    END LOOP;

    -- A public table whose only anon read came from a policy that also allowed writes would go dark.
    -- Refuse rather than guess at a replacement: add a SELECT policy for anon first, then run this again.
    IF item.public_read AND could_read AND NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = item.table_name AND permissive = 'PERMISSIVE'
        AND cmd = 'SELECT' AND roles && ARRAY['anon', 'public']::name[]) THEN
      RAISE EXCEPTION '% was readable with the anon key only through a policy that also allowed writes; add a SELECT policy for anon and run this migration again', item.table_name;
    END IF;

    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC', relation);
    FOREACH role_name IN ARRAY untrusted LOOP
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM %I', relation, role_name);
      IF item.public_read THEN
        EXECUTE format('GRANT SELECT ON TABLE %s TO %I', relation, role_name);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE %s TO service_role', relation);
    END IF;

    -- REVOKE only removes what the current role granted, and a role can inherit privileges from another,
    -- so check what anon and authenticated can actually do now.
    FOREACH role_name IN ARRAY untrusted LOOP
      IF has_any_column_privilege(role_name, relation, 'INSERT')
        OR has_any_column_privilege(role_name, relation, 'UPDATE')
        OR has_table_privilege(role_name, relation, 'DELETE')
        OR has_table_privilege(role_name, relation, 'TRUNCATE')
        OR has_any_column_privilege(role_name, relation, 'REFERENCES')
        OR has_table_privilege(role_name, relation, 'TRIGGER')
        OR has_any_column_privilege(role_name, relation, 'SELECT') <> item.public_read THEN
        RAISE EXCEPTION '% still has privileges on % that this migration removes (granted by another role, or inherited)', role_name, item.table_name;
      END IF;
    END LOOP;
    IF EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = item.table_name AND permissive = 'PERMISSIVE'
        AND roles && untrusted_policy_roles AND (cmd <> 'SELECT' OR NOT item.public_read)) THEN
      RAISE EXCEPTION 'a policy on % still lets anon or authenticated in', item.table_name;
    END IF;
  END LOOP;

  -- These functions accept a student id from their caller. Only the reader's server calls them now.
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('get_count_learning_records', 'increment_calendar', 'record_page_view', 'record_heartbeat')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn.signature);
    FOREACH role_name IN ARRAY untrusted LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', fn.signature, role_name);
      IF has_function_privilege(role_name, fn.signature::oid, 'EXECUTE') THEN
        RAISE EXCEPTION '% can still execute %', role_name, fn.signature;
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn.signature);
    END IF;
  END LOOP;
END $$;
