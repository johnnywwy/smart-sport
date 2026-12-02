DO $migration$ BEGIN
CREATE TABLE public.todos (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  no text NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  assignee_org_id uuid NOT NULL,
  required_permission text NOT NULL,
  ref_type text NOT NULL,
  ref_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending',
  handled_by uuid,
  handled_at timestamptz,
  comment text,
  CONSTRAINT todos_values CHECK (
    version >= 0
    AND type IN ('transfer_confirm','subscription_review','tenant_delivery_confirm')
    AND status IN ('pending','approved','rejected','cancelled','expired')
    AND length(btrim(title)) > 0
    AND length(btrim(required_permission)) > 0
    AND length(btrim(ref_type)) > 0
    AND jsonb_typeof(payload) = 'object'
  ),
  CONSTRAINT todos_lifecycle CHECK (
    (status IN ('approved','rejected')) = (handled_at IS NOT NULL)
    AND (status IN ('approved','rejected')) = (handled_by IS NOT NULL)
    AND (status <> 'rejected' OR length(btrim(coalesce(comment,''))) > 0)
    AND (comment IS NULL OR length(btrim(comment)) > 0)
  )
);
CREATE UNIQUE INDEX todos_no_active_unique ON public.todos(no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX todos_pending_ref_unique ON public.todos(type,ref_type,ref_id) WHERE deleted_at IS NULL AND status='pending';
CREATE INDEX todos_assignee_pending_idx ON public.todos(assignee_org_id,created_at,id) WHERE deleted_at IS NULL AND status='pending';
CREATE INDEX todos_assignee_status_idx ON public.todos(assignee_org_id,status,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX todos_creator_idx ON public.todos(created_by,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX todos_ref_idx ON public.todos(ref_type,ref_id) WHERE deleted_at IS NULL;
END $migration$;
