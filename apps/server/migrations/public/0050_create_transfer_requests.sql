DO $migration$ BEGIN
CREATE TABLE public.transfer_requests (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  no text NOT NULL,
  id_hash varchar(64) NOT NULL,
  from_school_id uuid NOT NULL,
  to_school_id uuid NOT NULL,
  student_name text NOT NULL,
  id_type text NOT NULL,
  id_card_enc text NOT NULL,
  gender smallint NOT NULL,
  birthday timestamptz NOT NULL,
  class_id uuid NOT NULL,
  student_no text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  todo_id uuid,
  requester_identity_id uuid NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  comment text,
  reminded_at timestamptz,
  CONSTRAINT transfer_requests_values CHECK (
    version >= 0
    AND from_school_id <> to_school_id
    AND id_hash ~ '^[0-9a-f]{64}$'
    AND gender IN (1,2)
    AND status IN ('pending','approved','rejected','cancelled','expired')
    AND length(btrim(no)) > 0
    AND length(btrim(student_name)) > 0
    AND length(btrim(id_type)) > 0
    AND length(id_card_enc) > 0
    AND length(btrim(student_no)) > 0
    AND (status <> 'rejected' OR length(btrim(coalesce(comment,''))) > 0)
    AND (comment IS NULL OR length(btrim(comment)) > 0)
  ),
  CONSTRAINT transfer_requests_lifecycle CHECK (
    (status IN ('approved','rejected','cancelled')) = (decided_at IS NOT NULL)
    AND (status IN ('approved','rejected','cancelled')) = (decided_by IS NOT NULL)
  )
);
CREATE UNIQUE INDEX transfer_requests_no_active_unique ON public.transfer_requests(no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX transfer_requests_pending_unique ON public.transfer_requests(id_hash,to_school_id) WHERE deleted_at IS NULL AND status='pending';
CREATE INDEX transfer_requests_from_idx ON public.transfer_requests(from_school_id,status,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX transfer_requests_to_idx ON public.transfer_requests(to_school_id,status,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX transfer_requests_pending_age_idx ON public.transfer_requests(created_at,id) WHERE deleted_at IS NULL AND status='pending';
END $migration$;
