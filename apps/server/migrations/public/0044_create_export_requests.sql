DO $migration$ BEGIN
CREATE TABLE public.export_requests (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 task_id uuid NOT NULL,
 identity_id uuid NOT NULL,
 org_id uuid NOT NULL,
 school_id uuid NOT NULL,
 feature text NOT NULL,
 include_sensitive boolean NOT NULL DEFAULT false,
 payload jsonb NOT NULL,
 status text NOT NULL DEFAULT 'queued',
 file_id uuid,
 row_count integer NOT NULL DEFAULT 0,
 CONSTRAINT export_requests_values CHECK (
  version >= 0
  AND feature IN ('student','class','teacher','teaching-class')
  AND status IN ('queued','running','done','failed')
  AND row_count >= 0
  AND jsonb_typeof(payload) = 'object'
 )
);
CREATE INDEX export_requests_task_idx ON public.export_requests(task_id) WHERE deleted_at IS NULL;
CREATE INDEX export_requests_owner_idx ON public.export_requests(identity_id, created_at, id) WHERE deleted_at IS NULL;
END $migration$;
