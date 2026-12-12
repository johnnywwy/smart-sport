DO $migration$ BEGIN
CREATE TABLE public.rope_pk_rooms (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 invite_code varchar(6) NOT NULL,
 invite_expires_at timestamptz NOT NULL,
 host_school_id uuid NOT NULL REFERENCES public.orgs(id),
 host_identity_id uuid NOT NULL,
 mode text NOT NULL DEFAULT 'free',
 scoring_mode text NOT NULL DEFAULT 'avg_jumps',
 status text NOT NULL DEFAULT 'waiting',
 server_start_at timestamptz,
 ended_at timestamptz,
 CONSTRAINT rope_pk_rooms_version_check CHECK (version >= 0),
 CONSTRAINT rope_pk_rooms_invite_check CHECK (invite_code ~ '^[0-9]{6}$' AND invite_expires_at > created_at),
 CONSTRAINT rope_pk_rooms_mode_check CHECK (mode IN ('countdown_60','countdown_120','free','target_count')),
 CONSTRAINT rope_pk_rooms_scoring_check CHECK (scoring_mode IN ('avg_jumps','total_jumps')),
 CONSTRAINT rope_pk_rooms_status_check CHECK (status IN ('waiting','ready','running','paused','finished')),
 CONSTRAINT rope_pk_rooms_time_check CHECK (ended_at IS NULL OR server_start_at IS NULL OR ended_at >= server_start_at)
);
CREATE UNIQUE INDEX rope_pk_rooms_invite_unique
 ON public.rope_pk_rooms(invite_code)
 WHERE deleted_at IS NULL AND status IN ('waiting','ready');
CREATE INDEX rope_pk_rooms_host_idx
 ON public.rope_pk_rooms(host_school_id, created_at)
 WHERE deleted_at IS NULL;
CREATE INDEX rope_pk_rooms_status_idx
 ON public.rope_pk_rooms(status, created_at)
 WHERE deleted_at IS NULL;

CREATE TABLE public.rope_pk_participants (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 room_id uuid NOT NULL REFERENCES public.rope_pk_rooms(id),
 school_id uuid NOT NULL REFERENCES public.orgs(id),
 school_name varchar(128) NOT NULL,
 session_id uuid NOT NULL,
 class_display_name varchar(256) NOT NULL,
 side text NOT NULL,
 ready boolean NOT NULL DEFAULT false,
 participant_count integer NOT NULL DEFAULT 0,
 total_jumps integer NOT NULL DEFAULT 0,
 avg_jumps integer NOT NULL DEFAULT 0,
 is_winner boolean NOT NULL DEFAULT false,
 CONSTRAINT rope_pk_participants_version_check CHECK (version >= 0),
 CONSTRAINT rope_pk_participants_side_check CHECK (side IN ('red','blue')),
 CONSTRAINT rope_pk_participants_counts_check CHECK (
  participant_count >= 0 AND total_jumps >= 0 AND avg_jumps >= 0
  AND length(btrim(school_name)) > 0 AND length(btrim(class_display_name)) > 0
 )
);
CREATE UNIQUE INDEX rope_pk_participants_room_session_unique
 ON public.rope_pk_participants(room_id, school_id, session_id)
 WHERE deleted_at IS NULL;
CREATE INDEX rope_pk_participants_room_idx
 ON public.rope_pk_participants(room_id, created_at)
 WHERE deleted_at IS NULL;
END $migration$;
