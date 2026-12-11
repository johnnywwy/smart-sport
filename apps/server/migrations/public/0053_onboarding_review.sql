DO $migration$ BEGIN
ALTER TABLE public.onboarding_drafts
 DROP CONSTRAINT IF EXISTS onboarding_drafts_status_check;
ALTER TABLE public.onboarding_drafts
 ADD COLUMN review_error text CHECK(review_error IS NULL OR length(review_error)<=500);
ALTER TABLE public.onboarding_drafts
 ADD CONSTRAINT onboarding_drafts_status_check CHECK(status IN ('draft','review','queued','provisioning','provision_failed','administrator','import','completed'));
ALTER TABLE public.onboarding_drafts
 DROP CONSTRAINT IF EXISTS onboarding_drafts_submission_check;
ALTER TABLE public.onboarding_drafts
 ADD CONSTRAINT onboarding_drafts_submission_check CHECK(status='draft' OR (status='review' AND school_id IS NOT NULL) OR (school_id IS NOT NULL AND task_id IS NOT NULL AND provision_event_id IS NOT NULL));
ALTER TABLE public.school_subscription_requests
 ADD COLUMN onboarding_draft_id uuid REFERENCES public.onboarding_drafts(id);
CREATE INDEX school_subscription_requests_onboarding_draft_idx ON public.school_subscription_requests(onboarding_draft_id,created_at DESC,id DESC) WHERE onboarding_draft_id IS NOT NULL AND deleted_at IS NULL;
END $migration$;
