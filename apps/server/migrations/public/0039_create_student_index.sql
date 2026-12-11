DO $migration$ BEGIN
CREATE TABLE public.student_index (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 id_hash varchar(64) NOT NULL,
 school_id uuid NOT NULL REFERENCES public.orgs(id),
 student_id uuid NOT NULL,
 user_id uuid REFERENCES public.users(id),
 status text NOT NULL,
 history jsonb NOT NULL DEFAULT '[]'::jsonb,
 CONSTRAINT student_index_values CHECK (
  version >= 0
  AND id_hash ~ '^[0-9a-f]{64}$'
  AND status IN ('studying', 'transferred_out', 'graduated')
  AND jsonb_typeof(history) = 'array'
 )
);
CREATE UNIQUE INDEX student_index_studying_hash_unique
 ON public.student_index(id_hash)
 WHERE deleted_at IS NULL AND status = 'studying';
CREATE INDEX student_index_id_hash_idx
 ON public.student_index(id_hash)
 WHERE deleted_at IS NULL;
CREATE INDEX student_index_school_student_idx
 ON public.student_index(school_id, student_id)
 WHERE deleted_at IS NULL;
END $migration$;
