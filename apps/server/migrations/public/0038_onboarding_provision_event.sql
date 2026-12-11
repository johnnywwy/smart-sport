DO $migration$ BEGIN
ALTER TABLE public.onboarding_drafts ADD COLUMN provision_event_id uuid;
CREATE UNIQUE INDEX onboarding_drafts_provision_event_unique ON public.onboarding_drafts(provision_event_id) WHERE provision_event_id IS NOT NULL;
ALTER TABLE public.onboarding_drafts ADD CONSTRAINT onboarding_drafts_submission_check CHECK(status='draft' OR (school_id IS NOT NULL AND task_id IS NOT NULL AND provision_event_id IS NOT NULL));
END $migration$;
