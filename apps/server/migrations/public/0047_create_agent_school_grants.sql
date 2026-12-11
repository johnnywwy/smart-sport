DO $migration$ BEGIN
CREATE TABLE public.agent_school_grants (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 agent_id uuid NOT NULL REFERENCES public.orgs(id),
 school_id uuid NOT NULL REFERENCES public.orgs(id),
 permissions text[] NOT NULL,
 valid_from timestamptz NOT NULL DEFAULT now(),
 valid_to timestamptz NOT NULL,
 granted_by uuid,
 revoked_at timestamptz,
 revoked_by uuid,
 revoke_reason text,
 CONSTRAINT agent_school_grants_values CHECK (
  version >= 0
  AND cardinality(permissions) > 0
  AND valid_from <= valid_to
  AND (
   (revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL)
   OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL
       AND length(btrim(revoke_reason)) BETWEEN 2 AND 200)
  )
 )
);
CREATE UNIQUE INDEX agent_school_grants_active_unique
 ON public.agent_school_grants(agent_id, school_id)
 WHERE revoked_at IS NULL AND deleted_at IS NULL;
CREATE INDEX agent_school_grants_school_idx
 ON public.agent_school_grants(school_id, created_at, id)
 WHERE deleted_at IS NULL;
CREATE INDEX agent_school_grants_agent_idx
 ON public.agent_school_grants(agent_id)
 WHERE deleted_at IS NULL;
END $migration$;
