DO $migration$ BEGIN
CREATE TABLE public.notifications (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 user_id uuid NOT NULL,
 identity_id uuid,
 client text NOT NULL,
 category text NOT NULL,
 title text NOT NULL,
 content text NOT NULL,
 link text,
 read_at timestamptz,
 CONSTRAINT notifications_values CHECK (
  version >= 0
  AND client IN ('admin','mobile')
  AND category IN ('task','todo','subscription','system')
  AND length(btrim(title)) > 0
  AND length(btrim(content)) > 0
  AND (link IS NULL OR length(btrim(link)) > 0)
 )
);
CREATE INDEX notifications_inbox_idx ON public.notifications(user_id,client,created_at,id) WHERE deleted_at IS NULL;
CREATE INDEX notifications_unread_idx ON public.notifications(user_id,client) WHERE deleted_at IS NULL AND read_at IS NULL;
CREATE TABLE public.email_messages (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 user_id uuid NOT NULL,
 identity_id uuid,
 to_email varchar(128) NOT NULL,
 subject text NOT NULL,
 body text NOT NULL,
 dedupe_key text,
 status text NOT NULL DEFAULT 'queued',
 attempts integer NOT NULL DEFAULT 0,
 sent_at timestamptz,
 last_error text,
 CONSTRAINT email_messages_values CHECK (
  version >= 0
  AND attempts >= 0
  AND status IN ('queued','sent','failed')
  AND length(btrim(to_email)) > 0
  AND length(btrim(subject)) > 0
  AND length(btrim(body)) > 0
  AND (status='sent') = (sent_at IS NOT NULL)
  AND (last_error IS NULL OR last_error='mail_not_configured')
 )
);
CREATE UNIQUE INDEX email_messages_dedupe_active_unique ON public.email_messages(user_id,dedupe_key) WHERE deleted_at IS NULL AND dedupe_key IS NOT NULL AND status <> 'failed';
CREATE INDEX email_messages_status_idx ON public.email_messages(status,created_at) WHERE deleted_at IS NULL;
END $migration$;
