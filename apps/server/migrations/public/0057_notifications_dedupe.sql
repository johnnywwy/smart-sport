DO $migration$ BEGIN
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_values;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_values_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_values_check CHECK (
  version >= 0
  AND client IN ('admin','mobile')
  AND category IN ('task','todo','subscription','system')
  AND length(btrim(title)) > 0
  AND length(btrim(content)) > 0
  AND (link IS NULL OR length(btrim(link)) > 0)
  AND (dedupe_key IS NULL OR (length(btrim(dedupe_key)) > 0 AND length(dedupe_key) <= 256))
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_active_unique
  ON public.notifications(user_id, client, (COALESCE(identity_id, '00000000-0000-0000-0000-000000000000'::uuid)), dedupe_key)
  WHERE deleted_at IS NULL AND dedupe_key IS NOT NULL;
END $migration$;
