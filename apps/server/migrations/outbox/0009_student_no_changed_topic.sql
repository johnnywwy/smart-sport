DO $migration$ BEGIN
ALTER TABLE public.outbox_events DROP CONSTRAINT outbox_events_topic_check;
ALTER TABLE public.outbox_events ADD CONSTRAINT outbox_events_topic_check CHECK(topic IN ('school.student.created','school.student.status_changed','school.student.no_changed','subscription.changed','scope.changed','onboarding.provision.requested','onboarding.completed','import.confirm.requested','import.undo.requested','export.create.requested','tenant.export.requested','message.email.requested','rollover.run.requested','rollover.undo.requested','audit.recorded'));
END $migration$;
