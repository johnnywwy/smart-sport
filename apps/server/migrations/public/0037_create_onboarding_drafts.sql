DO $migration$ BEGIN
CREATE TABLE public.onboarding_drafts (
 id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid REFERENCES public.identities(id), updated_by uuid REFERENCES public.identities(id), deleted_at timestamptz, version integer NOT NULL DEFAULT 0 CHECK(version>=0),
 org_id uuid NOT NULL REFERENCES public.orgs(id), status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','queued','provisioning','provision_failed','administrator','import','completed')),
 step integer NOT NULL DEFAULT 1 CHECK(step BETWEEN 1 AND 6), school jsonb CHECK(school IS NULL OR jsonb_typeof(school)='object'), profile jsonb CHECK(profile IS NULL OR jsonb_typeof(profile)='object'), service jsonb CHECK(service IS NULL OR jsonb_typeof(service)='object'),
 school_id uuid REFERENCES public.orgs(id), task_id uuid REFERENCES public.tasks(id), administrator_identity_id uuid REFERENCES public.identities(id)
);
CREATE INDEX onboarding_drafts_owner_idx ON public.onboarding_drafts(org_id,created_by,updated_at DESC,id DESC) WHERE deleted_at IS NULL;
END $migration$;
