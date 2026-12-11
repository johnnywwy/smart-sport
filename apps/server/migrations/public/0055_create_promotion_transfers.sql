DO $migration$ BEGIN
ALTER TABLE public.school_profiles
  ADD COLUMN counterpart_school_id uuid REFERENCES public.orgs(id);

CREATE TABLE public.promotion_transfers (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  no text NOT NULL,
  id_hash varchar(64) NOT NULL,
  from_school_id uuid NOT NULL REFERENCES public.orgs(id),
  to_school_id uuid NOT NULL REFERENCES public.orgs(id),
  rollover_id uuid NOT NULL REFERENCES public.school_rollovers(id),
  student_id uuid NOT NULL,
  student_index_id uuid NOT NULL,
  student_name text NOT NULL,
  id_type text NOT NULL,
  id_card_enc text NOT NULL,
  gender smallint NOT NULL,
  birthday timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  class_id uuid,
  student_no text,
  todo_id uuid,
  requester_identity_id uuid NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  comment text,
  reminded_at timestamptz,
  CONSTRAINT promotion_transfers_values CHECK (
    version >= 0
    AND from_school_id <> to_school_id
    AND id_hash ~ '^[0-9a-f]{64}$'
    AND gender IN (1,2)
    AND status IN ('pending','approved','rejected','cancelled','expired')
    AND length(btrim(no)) > 0
    AND length(btrim(student_name)) > 0
    AND length(btrim(id_type)) > 0
    AND length(id_card_enc) > 0
    AND (status <> 'rejected' OR length(btrim(coalesce(comment,''))) > 0)
    AND (comment IS NULL OR length(btrim(comment)) > 0)
    AND (status <> 'approved' OR (class_id IS NOT NULL AND length(btrim(coalesce(student_no,''))) > 0))
  ),
  CONSTRAINT promotion_transfers_lifecycle CHECK (
    (status IN ('approved','rejected','cancelled')) = (decided_at IS NOT NULL)
    AND (status IN ('approved','rejected','cancelled')) = (decided_by IS NOT NULL)
  )
);
CREATE UNIQUE INDEX promotion_transfers_no_active_unique ON public.promotion_transfers(no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX promotion_transfers_pending_unique ON public.promotion_transfers(id_hash,to_school_id) WHERE deleted_at IS NULL AND status='pending';
CREATE INDEX promotion_transfers_from_idx ON public.promotion_transfers(from_school_id,status,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX promotion_transfers_to_idx ON public.promotion_transfers(to_school_id,status,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX promotion_transfers_rollover_idx ON public.promotion_transfers(rollover_id,status) WHERE deleted_at IS NULL;
CREATE INDEX promotion_transfers_pending_age_idx ON public.promotion_transfers(created_at,id) WHERE deleted_at IS NULL AND status='pending';

ALTER TABLE public.todos DROP CONSTRAINT todos_values;
ALTER TABLE public.todos ADD CONSTRAINT todos_values CHECK (
  type IN ('transfer_confirm','promotion_confirm','subscription_review','tenant_delivery_confirm')
  AND status IN ('pending','approved','rejected','cancelled','expired')
  AND length(btrim(title)) > 0
  AND length(btrim(required_permission)) > 0
  AND length(btrim(ref_type)) > 0
  AND jsonb_typeof(payload) = 'object'
  AND version >= 0
);
END $migration$;
