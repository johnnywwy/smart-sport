DO $migration$ BEGIN
CREATE TABLE public.import_batches (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 no text NOT NULL,
 identity_id uuid NOT NULL,
 org_id uuid NOT NULL,
 school_id uuid,
 feature text NOT NULL,
 file_id uuid NOT NULL REFERENCES public.files(id),
 status text NOT NULL,
 total integer NOT NULL DEFAULT 0,
 created_count integer NOT NULL DEFAULT 0,
 updated_count integer NOT NULL DEFAULT 0,
 skipped_count integer NOT NULL DEFAULT 0,
 created_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
 expires_at timestamptz NOT NULL,
 confirmed_by uuid,
 confirmed_at timestamptz,
 undone_by uuid,
 undone_at timestamptz,
 CONSTRAINT import_batches_values CHECK (version >= 0 AND feature IN ('class','student','teacher','teaching-class') AND status IN ('previewed','importing','done','undoing','undone','failed') AND total >= 0 AND created_count >= 0 AND updated_count >= 0 AND skipped_count >= 0 AND jsonb_typeof(created_ids) = 'object')
);
CREATE UNIQUE INDEX import_batches_no_active_unique ON public.import_batches(no) WHERE deleted_at IS NULL;
CREATE INDEX import_batches_owner_idx ON public.import_batches(identity_id, created_at, id) WHERE deleted_at IS NULL;
END $migration$;
