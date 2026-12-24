-- Broken course pages that students chose to report, for the course's lecturers (issue #780, Rules 0972-0978).
--
-- One row per address per course: a repeated report adds to its count, so a class meeting one broken link is
-- one line for the lecturer. No column says who reported it.
--
-- Only the reader's server uses this (src/apps/reader/src/routes/api/courses/[courseid]/broken-links), with the
-- service_role key. The table has Row-Level Security and no policy, so the anon key can neither read nor write
-- it, and the function runs as its caller, so calling it with the anon key is refused by the same rule.
CREATE TABLE IF NOT EXISTS broken_page_reports (
  course_id TEXT NOT NULL,
  route TEXT NOT NULL,
  from_route TEXT,
  reports INTEGER NOT NULL DEFAULT 1,
  first_reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, route)
);

ALTER TABLE broken_page_reports ENABLE ROW LEVEL SECURITY;

-- Saves one report, and returns false instead when the course already lists 200 other addresses.
CREATE OR REPLACE FUNCTION report_broken_page(p_course_id TEXT, p_route TEXT, p_from_route TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- One report per course at a time, so that two new addresses cannot both be counted as the 200th.
  PERFORM pg_advisory_xact_lock(hashtextextended('broken_page_reports:' || p_course_id, 0));
  IF NOT EXISTS (SELECT 1 FROM public.broken_page_reports WHERE course_id = p_course_id AND route = p_route)
    AND (SELECT count(*) FROM public.broken_page_reports WHERE course_id = p_course_id) >= 200 THEN
    RETURN false;
  END IF;
  INSERT INTO public.broken_page_reports AS kept (course_id, route, from_route)
  VALUES (p_course_id, p_route, p_from_route)
  ON CONFLICT (course_id, route) DO UPDATE
    SET reports = kept.reports + 1,
        last_reported_at = now(),
        from_route = COALESCE(EXCLUDED.from_route, kept.from_route);
  RETURN true;
END;
$$;
