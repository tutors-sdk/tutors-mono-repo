-- app_errors: bound what the public key can store.
--
-- Browsers insert their own error reports with the anon key, which every page ships, so anyone can insert any
-- number of rows of any size. This trigger keeps the first 500 rows of each level in any hour and shortens long
-- fields. A row over the cap is dropped without an error: the insert still answers 201, so an app that is
-- reporting errors is never handed another one. Warnings and errors are counted apart, so a flood of one does not
-- hide the other.
--
-- It runs only for anon and authenticated. created_at is set here because a caller could otherwise backdate rows
-- to stay out of the count. The count is approximate when inserts run at the same moment.
--
-- Expand only: the previous release's inserts work unchanged. plpgsql and a WHEN on the role's name, so it also
-- applies to a database without Supabase's roles (the release harness).

CREATE OR REPLACE FUNCTION public.cap_app_errors()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  hourly_cap constant int := 500;
  stored int;
BEGIN
  SELECT count(*) INTO stored FROM (
    SELECT 1 FROM app_errors e WHERE e.level = NEW.level AND e.created_at > now() - interval '1 hour' LIMIT hourly_cap
  ) recent;
  IF stored >= hourly_cap THEN
    RETURN NULL;
  END IF;

  NEW.created_at := now();
  NEW.app := left(NEW.app, 50);
  NEW.message := left(NEW.message, 1000);
  NEW.url := left(NEW.url, 1000);
  NEW.user_agent := left(NEW.user_agent, 300);
  NEW.course_id := left(NEW.course_id, 200);
  NEW.student_id := left(NEW.student_id, 100);
  IF length(NEW.context::text) > 4000 THEN
    NEW.context := jsonb_build_object('truncated', left(NEW.context::text, 1000));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cap_app_errors() FROM PUBLIC;

CREATE OR REPLACE TRIGGER cap_app_errors
  BEFORE INSERT ON public.app_errors
  FOR EACH ROW
  WHEN (current_user IN ('anon', 'authenticated'))
  EXECUTE FUNCTION public.cap_app_errors();
