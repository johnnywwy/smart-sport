DO $migration$ BEGIN
ALTER TABLE public.outbox_events DROP CONSTRAINT outbox_events_topic_check;
ALTER TABLE public.outbox_events ADD CONSTRAINT outbox_events_topic_check CHECK(topic IN ('school.student.created','school.student.status_changed','subscription.changed','scope.changed','onboarding.provision.requested','onboarding.completed'));
ALTER TABLE public.outbox_events DROP CONSTRAINT outbox_events_school_check;
ALTER TABLE public.outbox_events ADD CONSTRAINT outbox_events_school_check CHECK((topic NOT LIKE 'school.%' AND topic NOT LIKE 'onboarding.%') OR school_id IS NOT NULL);
END $migration$;
