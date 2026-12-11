DO $migration$ BEGIN
ALTER TABLE public.files DROP CONSTRAINT files_upload_values;
ALTER TABLE public.files ADD CONSTRAINT files_upload_values CHECK (
  size BETWEEN 1 AND 20971520
  AND purpose IN ('import', 'export')
  AND sha256 ~ '^[0-9a-f]{64}$'
  AND expires_at > created_at
);
END $migration$;
