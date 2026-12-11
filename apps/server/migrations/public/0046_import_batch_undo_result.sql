DO $migration$ BEGIN
ALTER TABLE public.import_batches ADD COLUMN undone_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.import_batches ADD COLUMN undo_skipped jsonb NOT NULL DEFAULT '[]'::jsonb;
END $migration$;
