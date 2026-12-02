DO $migration$ BEGIN
ALTER TABLE public.import_batches ADD COLUMN task_id uuid;
END $migration$;
