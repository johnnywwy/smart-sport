DO $migration$ BEGIN
ALTER TABLE public.import_batches ADD COLUMN academic_year_id uuid;
ALTER TABLE public.import_batches ADD COLUMN semester_id uuid;
END $migration$;
