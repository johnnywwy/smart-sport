DO $migration$ BEGIN
ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS import_batches_values;
ALTER TABLE public.import_batches ADD CONSTRAINT import_batches_values CHECK (version >= 0 AND feature IN ('class','student','teacher','teaching-class','college','major','score') AND status IN ('previewed','importing','done','undoing','undone','failed') AND total >= 0 AND created_count >= 0 AND updated_count >= 0 AND skipped_count >= 0 AND jsonb_typeof(created_ids) = 'object');
ALTER TABLE public.export_requests DROP CONSTRAINT IF EXISTS export_requests_values;
ALTER TABLE public.export_requests ADD CONSTRAINT export_requests_values CHECK (
  version >= 0
  AND feature IN ('student','class','teacher','teaching-class','agent-grant-overview','college','major','score')
  AND status IN ('queued','running','done','failed')
  AND row_count >= 0
  AND jsonb_typeof(payload) = 'object'
  AND ((feature = 'agent-grant-overview' AND school_id IS NULL) OR (feature <> 'agent-grant-overview' AND school_id IS NOT NULL))
 );
END $migration$;
