DO $migration$ BEGIN
CREATE TABLE public.school_rollovers (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id),
  school_id uuid NOT NULL REFERENCES public.orgs(id),
  status text NOT NULL DEFAULT 'pending',
  options jsonb NOT NULL DEFAULT '{}',
  summary jsonb,
  created_ids jsonb NOT NULL DEFAULT '{}',
  task_id uuid,
  confirmed_by uuid,
  confirmed_at timestamptz,
  undo_deadline timestamptz,
  undone_by uuid,
  undone_at timestamptz,
  failure_reason text,
  CONSTRAINT school_rollovers_values CHECK (
    version >= 0
    AND status IN ('pending','running','done','failed','undoing','undone')
    AND jsonb_typeof(options) = 'object'
    AND jsonb_typeof(created_ids) = 'object'
    AND (summary IS NULL OR jsonb_typeof(summary) = 'object')
  ),
  CONSTRAINT school_rollovers_lifecycle CHECK (
    (status IN ('done','undoing','undone')) = (confirmed_at IS NOT NULL)
    AND (status <> 'undone' OR undone_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX school_rollovers_active_unique ON public.school_rollovers(school_id, academic_year_id) WHERE deleted_at IS NULL AND status <> 'undone';
CREATE INDEX school_rollovers_school_idx ON public.school_rollovers(school_id, status, created_at, id) WHERE deleted_at IS NULL;
END $migration$;
