-- The anon access an upgraded database may still hold before
-- supabase/migrations/20261216000000_revoke_anon_student_data.sql, for
-- tests/bdd/features/developer/anon-data-access.feature. Applied after supabase-defaults.sql and before the
-- migrations. Everything here is made up.
--
-- The content-lock script as it was before this change, the whiteboard script some databases ran by hand, the two
-- student-counter functions that predate the migrations (with an overload, so the migration has to find them by
-- name rather than by one signature; the signatures are made up from the arguments the reader passes), and write
-- access installed by hand under names no migration knows, including grants to PUBLIC.

-- packages/svelte/utils/rbac/sql/002_content_locks.sql before this change.
CREATE TABLE IF NOT EXISTS tutors_content_locks (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  course_id   text NOT NULL,
  lo_route    text NOT NULL,
  locked      boolean NOT NULL DEFAULT true,
  locked_by   text NOT NULL,
  locked_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, lo_route)
);
CREATE INDEX IF NOT EXISTS idx_content_locks_course_id ON tutors_content_locks (course_id);
ALTER TABLE tutors_content_locks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "content_locks_select" ON tutors_content_locks FOR SELECT USING (true);
CREATE POLICY "content_locks_insert" ON tutors_content_locks FOR INSERT WITH CHECK (true);
CREATE POLICY "content_locks_update" ON tutors_content_locks FOR UPDATE USING (true);
CREATE POLICY "content_locks_delete" ON tutors_content_locks FOR DELETE USING (true);

-- The hand-run whiteboard script (003_whiteboard_scenes.sql, removed in PR #320); 20261017000000 keeps the table.
CREATE TABLE IF NOT EXISTS whiteboard_scenes (
  room_id TEXT PRIMARY KEY,
  elements JSONB NOT NULL DEFAULT '[]',
  app_state JSONB NOT NULL DEFAULT '{}',
  files JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE whiteboard_scenes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read whiteboard scenes" ON whiteboard_scenes FOR SELECT USING (true);
CREATE POLICY "Authenticated users can upsert whiteboard scenes" ON whiteboard_scenes FOR ALL USING (auth.role() = 'authenticated');

CREATE OR REPLACE FUNCTION public.get_count_learning_records(field_name text, course_base text, user_name text, lo_key text)
RETURNS TABLE (increment bigint) LANGUAGE sql AS $$
  SELECT CASE field_name WHEN 'count' THEN count ELSE duration END FROM learning_records
  WHERE course_id = course_base AND student_id = user_name AND lo_id = lo_key
$$;
CREATE OR REPLACE FUNCTION public.increment_calendar(field_name text, row_id date, student_id_value text, course_id_value text)
RETURNS void LANGUAGE sql AS $$
  UPDATE calendar SET timeactive = coalesce(timeactive, 0) + 1 WHERE id = row_id AND studentid = student_id_value AND courseid = course_id_value
$$;
CREATE OR REPLACE FUNCTION public.increment_calendar(row_id date, student_id_value text, course_id_value text)
RETURNS void LANGUAGE sql AS $$
  UPDATE calendar SET timeactive = coalesce(timeactive, 0) + 1 WHERE id = row_id AND studentid = student_id_value AND courseid = course_id_value
$$;

-- Installed by hand, under names no migration knows.
GRANT SELECT, INSERT, UPDATE ON public.calendar TO PUBLIC;
GRANT ALL ON public."tutors-connect-profiles" TO PUBLIC;
CREATE POLICY "Enable insert for everyone" ON public.calendar FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "profiles for signed-in users" ON public."tutors-connect-profiles" FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "presence writes" ON public."tutors-connect-latest" FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "catalogue updates" ON public."tutors-connect-courses" FOR UPDATE TO authenticated USING (true);
