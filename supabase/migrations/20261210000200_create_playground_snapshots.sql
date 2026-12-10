-- Playground snapshots: a student's playground workspace, handed to their lecturer.
--
-- Playgrounds run and save in the browser; a row exists here only because a student
-- pressed Hand in (or ticked "let my lecturer watch", which hands in as they type).
-- The reader reads and writes these rows through its own server route
-- (apps/reader/src/routes/api/courses/[courseid]/playground), which takes the student
-- from the verified session and decides who teaches the course from the course's own
-- enrollment, using the service_role key. So the table gets RLS with no policy at all:
-- anon reaches nothing, and service_role bypasses RLS.
CREATE TABLE IF NOT EXISTS playground_snapshots (
  student_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  lo_id TEXT NOT NULL,
  student_name TEXT,
  runtime TEXT NOT NULL CHECK (runtime IN ('python', 'javascript', 'typescript')),
  entry TEXT NOT NULL,
  -- The whole workspace as [{path, content}]: what the student had, not a diff against
  -- the exercise, because the exercise may have moved on since.
  files JSONB NOT NULL DEFAULT '[]',
  -- What the student saw the last time they ran it.
  last_output TEXT,
  last_ok BOOLEAN,
  -- True while the student lets their lecturer watch as they type.
  live BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, course_id, lo_id)
);

CREATE INDEX IF NOT EXISTS idx_playground_snapshots_lo ON playground_snapshots (course_id, lo_id, updated_at DESC);

ALTER TABLE playground_snapshots ENABLE ROW LEVEL SECURITY;
