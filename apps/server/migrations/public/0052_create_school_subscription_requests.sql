DO $migration$ BEGIN
ALTER TABLE public.school_subscription_logs DROP CONSTRAINT IF EXISTS school_subscription_logs_action_check;
ALTER TABLE public.school_subscription_logs ADD CONSTRAINT school_subscription_logs_action_check CHECK(action IN ('initialize','status_changed','request_approved'));
CREATE TABLE public.school_subscription_requests (
 id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid, updated_by uuid, deleted_at timestamptz, version integer NOT NULL DEFAULT 0,
 school_id uuid NOT NULL REFERENCES public.orgs(id), no text NOT NULL, type text NOT NULL, status text NOT NULL,
 contract_no text, service_start timestamptz NOT NULL, service_end timestamptz NOT NULL, grace_days integer NOT NULL,
 sales_identity_id uuid REFERENCES public.identities(id), apps jsonb NOT NULL CHECK(jsonb_typeof(apps)='array'),
 requester_identity_id uuid NOT NULL REFERENCES public.identities(id), requester_org_id uuid NOT NULL REFERENCES public.orgs(id),
 todo_id uuid REFERENCES public.todos(id), decided_by uuid REFERENCES public.identities(id), decided_at timestamptz, comment text,
 CONSTRAINT school_subscription_requests_values CHECK(version>=0 AND service_start<=service_end AND grace_days BETWEEN 0 AND 365 AND type IN ('open','renew','change') AND status IN ('pending','approved','rejected','cancelled') AND (contract_no IS NULL OR length(btrim(contract_no)) BETWEEN 1 AND 128) AND (comment IS NULL OR length(comment)<=500))
);
CREATE UNIQUE INDEX school_subscription_requests_no_active_unique ON public.school_subscription_requests(no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX school_subscription_requests_pending_unique ON public.school_subscription_requests(school_id) WHERE deleted_at IS NULL AND status='pending';
CREATE INDEX school_subscription_requests_school_idx ON public.school_subscription_requests(school_id,created_at DESC,id);
END $migration$;
