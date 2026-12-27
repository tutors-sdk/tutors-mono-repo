-- tutors_content_locks: the content locks educators set (docs/guides/RBAC.md, "Supabase Setup").
--
-- Bootstrap for a database that does not have the table yet. Browsers read locks with the anon key; only the
-- reader's server writes them, with PRIVATE_SUPABASE_SERVICE_ROLE_KEY, after checking that the signed-in user
-- is an educator of the course (PUT /api/courses/:courseid/locks, docs/guides/SERVER-WRITES.md). So the table gets
-- one policy, a public read, and anon and authenticated get SELECT only.
--
-- Earlier versions of this script also created content_locks_insert, content_locks_update and
-- content_locks_delete, which let anyone holding the anon key write any lock. A database that already has the
-- table is left exactly as it is: operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql removes
-- those policies and grants there, and leaves the public read. Run this script before or after the
-- migrations; both orders end with the same permissions.
DO $$
DECLARE
  role_name text;
BEGIN
  IF to_regclass('public.tutors_content_locks') IS NOT NULL THEN
    RAISE NOTICE 'tutors_content_locks exists; left unchanged (its permissions are set by operate/supabase/migrations)';
    RETURN;
  END IF;

  CREATE TABLE public.tutors_content_locks (
    id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    course_id   text NOT NULL,
    lo_route    text NOT NULL,
    locked      boolean NOT NULL DEFAULT true,
    locked_by   text NOT NULL,
    locked_at   timestamptz NOT NULL DEFAULT now(),
    release_at  timestamptz,

    UNIQUE (course_id, lo_route)
  );

  CREATE INDEX idx_content_locks_course_id ON public.tutors_content_locks (course_id);

  ALTER TABLE public.tutors_content_locks ENABLE ROW LEVEL SECURITY;

  CREATE POLICY "content_locks_select" ON public.tutors_content_locks FOR SELECT USING (true);

  REVOKE ALL PRIVILEGES ON TABLE public.tutors_content_locks FROM PUBLIC;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.tutors_content_locks FROM %I', role_name);
      EXECUTE format('GRANT SELECT ON TABLE public.tutors_content_locks TO %I', role_name);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL PRIVILEGES ON TABLE public.tutors_content_locks TO service_role;
  END IF;
END $$;
