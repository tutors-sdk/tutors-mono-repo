-- Only the reader's server may claim Tutors Live's daily Realtime budget.
-- contract-for: v18.0.0
--
-- 20261016_realtime_live_budget.sql granted EXECUTE on realtime_claim_live_publish to anon and
-- authenticated, because its first draft had the reader's server call it with the public anon key. Every
-- release that calls it (v17.1.0 and v18.0.0) calls it from POST /api/live/activity with the service_role
-- key (serviceClient), and no browser calls it (tools/scripts/checks/browser-data-access.ts lists the
-- RPCs a browser may make). The anon key ships in every page, so this narrows the function to the role
-- that uses it. realtime_watch stays callable with the anon key: Tutors Live reports its watchers with it.
--
-- One DO block: it applies completely or not at all, a second run changes nothing, and a role or a
-- function the database lacks is skipped (the release harness has neither anon nor authenticated).
DO $$
DECLARE
  claim regprocedure := to_regprocedure('public.realtime_claim_live_publish(text)');
  role_name text;
BEGIN
  IF claim IS NULL THEN RETURN; END IF;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', claim);
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', claim, role_name);
      IF has_function_privilege(role_name, claim::oid, 'EXECUTE') THEN
        RAISE EXCEPTION '% can still execute %', role_name, claim;
      END IF;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', claim);
  END IF;
END $$;
