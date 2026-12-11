DO $migration$ BEGIN
ALTER TABLE public.import_batches ADD COLUMN result_file_id uuid REFERENCES public.files(id);
END $migration$;
