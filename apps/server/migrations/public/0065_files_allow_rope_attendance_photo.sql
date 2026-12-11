DO $migration$ BEGIN
ALTER TABLE public.files DROP CONSTRAINT IF EXISTS files_upload_values;
ALTER TABLE public.files ADD CONSTRAINT files_upload_values CHECK (
  size >= 1
  AND ((purpose IN ('import', 'export') AND size <= 20971520)
       OR (purpose = 'tenant-export' AND size <= 1073741824)
       OR (purpose = 'rope-attendance-photo' AND size <= 10485760))
  AND sha256 ~ '^[0-9a-f]{64}$'
  AND expires_at > created_at
);
END $migration$;
