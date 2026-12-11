DO $migration$ BEGIN
ALTER TABLE public.export_requests
 DROP CONSTRAINT IF EXISTS export_requests_values;
ALTER TABLE public.export_requests
 ADD CONSTRAINT export_requests_values CHECK (
  version >= 0
  AND feature IN ('student','class','teacher','teaching-class','agent-grant-overview')
  AND status IN ('queued','running','done','failed')
  AND row_count >= 0
  AND jsonb_typeof(payload) = 'object'
  AND ((feature = 'agent-grant-overview' AND school_id IS NULL) OR (feature <> 'agent-grant-overview' AND school_id IS NOT NULL))
 );
ALTER TABLE public.export_requests
 ALTER COLUMN school_id DROP NOT NULL;
END $migration$;
