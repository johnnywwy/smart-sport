DO $migration$ BEGIN
CREATE TABLE public.tenant_export_requests (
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
 status text NOT NULL DEFAULT 'queued',
 file_id uuid,
 row_count integer NOT NULL DEFAULT 0,
 delivery_todo_id uuid,
 CONSTRAINT tenant_export_requests_values CHECK (
  version >= 0
  AND status IN ('queued','running','done','failed')
  AND row_count >= 0
  AND ((status = 'done' AND file_id IS NOT NULL AND delivery_todo_id IS NOT NULL)
       OR status <> 'done')
 )
);
CREATE INDEX tenant_export_requests_task_idx ON public.tenant_export_requests(task_id) WHERE deleted_at IS NULL;
CREATE INDEX tenant_export_requests_school_status_idx ON public.tenant_export_requests(school_id, status, created_at, id) WHERE deleted_at IS NULL;
CREATE INDEX tenant_export_requests_owner_idx ON public.tenant_export_requests(identity_id, created_at, id) WHERE deleted_at IS NULL;
ALTER TABLE public.files DROP CONSTRAINT IF EXISTS files_upload_values;
ALTER TABLE public.files ADD CONSTRAINT files_upload_values CHECK (
  size >= 1
  AND ((purpose IN ('import', 'export') AND size <= 20971520)
       OR (purpose = 'tenant-export' AND size <= 1073741824))
  AND sha256 ~ '^[0-9a-f]{64}$'
  AND expires_at > created_at
);
END $migration$;
