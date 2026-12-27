-- Scheduled release of locked content (issue #779): when a lock opens for students by itself.
--
-- NULL, the value every existing lock gets, means only an educator can open it. The reader compares the time
-- with the clock when it reads the locks, so nothing in the database has to run at the release time.
--
-- Expand only: the previous release neither reads nor writes the column. The table is created outside this
-- directory (src/platform/rbac/sql/002_content_locks.sql), so a database that lacks it is left alone.
ALTER TABLE IF EXISTS public.tutors_content_locks ADD COLUMN IF NOT EXISTS release_at timestamptz;
