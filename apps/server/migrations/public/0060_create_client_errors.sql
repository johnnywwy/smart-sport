DO $migration$ BEGIN
CREATE TABLE public.client_errors (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 fingerprint varchar(64) NOT NULL,
 kind varchar(16) NOT NULL,
 message text NOT NULL,
 stack text,
 route varchar(200),
 user_agent varchar(300),
 identity_id uuid,
 org_id uuid,
 school_id uuid,
 trace_id uuid,
 occurrences integer NOT NULL DEFAULT 1,
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT client_errors_values CHECK (
  version >= 0
  AND kind IN ('render','window','promise')
  AND length(message) BETWEEN 1 AND 500
  AND occurrences >= 1
 )
);
CREATE UNIQUE INDEX client_errors_fingerprint_unique
 ON public.client_errors(fingerprint)
 WHERE deleted_at IS NULL;
CREATE INDEX client_errors_seen_idx
 ON public.client_errors(last_seen_at DESC, id DESC)
 WHERE deleted_at IS NULL;
END $migration$;
