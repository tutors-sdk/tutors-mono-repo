-- Tutors Live counts at most a set number of watchers per feed.
--
-- realtime_claim_live_publish charges each publish 1 + the number of watchers of the topic, and
-- realtime_watch, which Tutors Live calls with the anon key every 60 seconds, recorded every watcher id
-- it was given. This bounds what one feed's watchers can add to the cost of a publish:
-- realtime_watch records a new watcher only while the feed has fewer than max_watchers_per_topic
-- (default 50) watchers heard from within watcher_ttl_seconds. A watcher already counted keeps
-- refreshing, and every call still answers with the day's tier, so Tutors Live behaves as before.
--
-- Expand only: a new realtime_settings column with a default, and realtime_watch replaced with the same
-- signature and answer. The previous release calls it unchanged. Operators can change the cap with
-- UPDATE realtime_settings SET max_watchers_per_topic = <n>.

ALTER TABLE public.realtime_settings ADD COLUMN IF NOT EXISTS max_watchers_per_topic int NOT NULL DEFAULT 50;

CREATE OR REPLACE FUNCTION public.realtime_watch(p_topic text, p_watcher text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s realtime_settings%ROWTYPE;
BEGIN
  IF p_topic IS NULL OR length(p_topic) = 0 OR length(p_topic) > 200 THEN
    RAISE EXCEPTION 'realtime_watch: topic must be 1 to 200 characters' USING ERRCODE = '22023';
  END IF;
  IF p_watcher IS NULL OR length(p_watcher) = 0 OR length(p_watcher) > 100 THEN
    RAISE EXCEPTION 'realtime_watch: watcher must be 1 to 100 characters' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO s FROM realtime_settings WHERE id;
  DELETE FROM realtime_watchers WHERE topic = p_topic AND seen_at < now() - make_interval(secs => s.watcher_ttl_seconds);

  IF EXISTS (SELECT 1 FROM realtime_watchers WHERE topic = p_topic AND watcher = p_watcher)
    OR (SELECT count(*) FROM realtime_watchers WHERE topic = p_topic) < s.max_watchers_per_topic THEN
    INSERT INTO realtime_watchers (topic, watcher, seen_at) VALUES (p_topic, p_watcher, now())
    ON CONFLICT (topic, watcher) DO UPDATE SET seen_at = EXCLUDED.seen_at;
  END IF;

  RETURN jsonb_build_object('tier', live_budget_tier((now() AT TIME ZONE 'utc')::date));
END;
$$;
