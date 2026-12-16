-- Probes for tests/bdd/features/developer/anon-data-access.feature: what anon, authenticated and service_role can
-- actually do to each table and function operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql covers,
-- and the permissions it leaves. Plain SQL, so the same file runs on PGlite in the tests and on a disposable
-- Postgres by hand. It lives in its own schema, access_probe, which nothing else uses; drop it after use.
--
-- Each probe runs as the role in a subtransaction that is always rolled back, so no probe changes a row.
-- access_probe.matrix() answers one row per (role, target, operation): 'allowed' when the statement succeeded and
-- touched at least one row, 'no rows' when it succeeded and touched none (Row-Level Security filtered them), and
-- 'refused' when it failed. A table or function that does not exist is left out.

CREATE SCHEMA IF NOT EXISTS access_probe;

CREATE OR REPLACE FUNCTION access_probe.attempt(p_role text, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  touched bigint;
BEGIN
  BEGIN
    PERFORM set_config('role', p_role, true);
    EXECUTE p_sql;
    GET DIAGNOSTICS touched = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'access_probe:' || touched;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'access_probe:%' THEN
      RETURN CASE WHEN substr(SQLERRM, 14)::bigint > 0 THEN 'allowed' ELSE 'no rows' END;
    END IF;
    RETURN 'refused';
  END;
END $$;

-- One row in every table, so that a read or a write that is let through has something to touch.
CREATE OR REPLACE FUNCTION access_probe.seed() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT * FROM access_probe.tables() LOOP
    IF to_regclass(format('public.%I', t.table_name)) IS NOT NULL THEN
      EXECUTE format('INSERT INTO public.%I %s ON CONFLICT DO NOTHING', t.table_name, replace(replace(t.insert_values, 'probe', 'seed'), '9001', '9000'));
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION access_probe.tables()
RETURNS TABLE (table_name text, insert_values text, update_set text)
LANGUAGE sql IMMUTABLE AS $$
  VALUES
    ('tutors-connect-users', '(github_id) VALUES (''probe-user'')', 'full_name = ''probe'''),
    ('tutors-connect-profiles', '("tutorId") VALUES (''probe-user'')', 'profile = ''{}'''),
    ('tutors-connect-latest', '(course_id, student_id) VALUES (''probe-course'', ''probe-user'')', 'payload = ''{}'''),
    ('tutors-connect-courses', '(course_id) VALUES (''probe-course'')', 'visit_count = 1'),
    ('learning_records', '(course_id, student_id, lo_id) VALUES (''probe-course'', ''probe-user'', ''/probe'')', 'duration = 1'),
    ('calendar', '(id, studentid, courseid) VALUES (''2026-01-01'', ''probe-user'', ''probe-course'')', 'timeactive = 1'),
    ('assignments', '(id, name) VALUES (9001, ''probe'')', 'name = ''probe'''),
    ('assignments_submissions', '(id, status) VALUES (9001, ''probe'')', 'status = ''probe'''),
    ('tutors_content_locks', '(course_id, lo_route, locked_by) VALUES (''probe-course'', ''/probe'', ''probe-user'')', 'locked = false'),
    ('whiteboard_scenes', '(room_id) VALUES (''probe-room'')', 'elements = ''[]''')
$$;

CREATE OR REPLACE FUNCTION access_probe.functions()
RETURNS TABLE (signature text, call text)
LANGUAGE sql IMMUTABLE AS $$
  VALUES
    ('public.get_count_learning_records(text,text,text,text)', 'SELECT * FROM public.get_count_learning_records(''count'', ''seed-course'', ''seed-user'', ''/seed'')'),
    ('public.increment_calendar(text,date,text,text)', 'SELECT public.increment_calendar(''timeactive'', ''2026-01-01'', ''seed-user'', ''seed-course'')'),
    ('public.increment_calendar(date,text,text)', 'SELECT public.increment_calendar(''2026-01-01'', ''seed-user'', ''seed-course'')'),
    ('public.record_page_view(text,text,text,text,date)', 'SELECT public.record_page_view(''probe-course'', ''probe-user'', ''/probe'', ''lab'', ''2026-01-01'')'),
    ('public.record_heartbeat(text,text,text,date)', 'SELECT public.record_heartbeat(''seed-course'', ''seed-user'', ''/seed'', ''2026-01-01'')')
$$;

CREATE OR REPLACE FUNCTION access_probe.matrix()
RETURNS TABLE (role_name text, target text, operation text, outcome text)
LANGUAGE plpgsql AS $$
DECLARE
  r text;
  t record;
  f record;
  rel text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    FOR t IN SELECT * FROM access_probe.tables() LOOP
      rel := format('public.%I', t.table_name);
      CONTINUE WHEN to_regclass(rel) IS NULL;
      role_name := r; target := t.table_name;
      operation := 'select'; outcome := access_probe.attempt(r, format('SELECT 1 FROM %s', rel)); RETURN NEXT;
      operation := 'insert'; outcome := access_probe.attempt(r, format('INSERT INTO %s %s', rel, t.insert_values)); RETURN NEXT;
      operation := 'update'; outcome := access_probe.attempt(r, format('UPDATE %s SET %s', rel, t.update_set)); RETURN NEXT;
      operation := 'delete'; outcome := access_probe.attempt(r, format('DELETE FROM %s', rel)); RETURN NEXT;
    END LOOP;
    FOR f IN SELECT * FROM access_probe.functions() LOOP
      CONTINUE WHEN to_regprocedure(f.signature) IS NULL;
      role_name := r; target := f.signature; operation := 'execute';
      outcome := access_probe.attempt(r, f.call);
      RETURN NEXT;
    END LOOP;
  END LOOP;
END $$;

-- The permissions the migration decides, as text, to compare one database with another: each table's grants to
-- anon, authenticated, service_role and PUBLIC, the policies that apply to anon, authenticated or PUBLIC, and
-- who may execute the functions from operate/supabase/migrations.
CREATE OR REPLACE FUNCTION access_probe.permissions() RETURNS SETOF text
LANGUAGE sql STABLE AS $$
  SELECT format('grant %s %s %s', c.relname, coalesce(g.rolname, 'PUBLIC'), a.privilege_type)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
  CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  LEFT JOIN pg_roles g ON g.oid = a.grantee
  WHERE c.relname IN (SELECT table_name FROM access_probe.tables())
    AND (a.grantee = 0 OR g.rolname IN ('anon', 'authenticated', 'service_role'))
  UNION ALL
  SELECT format('policy %s %s %s %s %s using(%s) check(%s)', tablename, policyname, permissive, cmd, roles, qual, with_check)
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename IN (SELECT table_name FROM access_probe.tables())
    AND roles && ARRAY['anon', 'authenticated', 'public']::name[]
  UNION ALL
  SELECT format('execute %s %s', p.oid::regprocedure, coalesce(g.rolname, 'PUBLIC'))
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
  CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  LEFT JOIN pg_roles g ON g.oid = a.grantee
  WHERE p.proname IN ('record_page_view', 'record_heartbeat')
    AND (a.grantee = 0 OR g.rolname IN ('anon', 'authenticated', 'service_role'))
  ORDER BY 1
$$;

SELECT access_probe.seed();
