-- Maker-checker on ledger corrections, enforced by the database:
-- a staff member never approves their own journal, and a staff-posted reversal always has an approver.
-- (Provider-driven reversals, posted_by 'provider:<name>', carry the provider's signed event as authority.)
ALTER TABLE ledger_journals
  ADD CONSTRAINT ledger_no_self_approval CHECK (approved_by IS NULL OR posted_by <> 'staff:' || approved_by::text),
  ADD CONSTRAINT ledger_staff_reversal_approved CHECK (reverses_journal_id IS NULL OR posted_by NOT LIKE 'staff:%' OR approved_by IS NOT NULL);

-- Pin search_path on our functions so a caller's search_path cannot redirect the tables they touch.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'ws\_%' LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', f);
  END LOOP;
END
$$;

-- No function in public is an API: only the owner (the server) calls them. Triggers and event
-- triggers still fire; Postgres checks EXECUTE only when they are created.
-- This also covers Supabase's rls_auto_enable() event trigger function where it exists.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
