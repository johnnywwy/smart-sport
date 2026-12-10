DO $migration$
BEGIN
  CREATE TABLE __SCHEMA__.sport_tasks (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    academic_year_id uuid NOT NULL,
    semester_id uuid NOT NULL,
    sport_item_code text NOT NULL,
    requirement_type text NOT NULL,
    requirement_value integer NOT NULL,
    label text,
    deadline timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'active',
    creator_identity_id uuid NOT NULL,
    creator_name text,
    CONSTRAINT sport_tasks_version_check CHECK (version >= 0),
    CONSTRAINT sport_tasks_item_check CHECK (length(btrim(sport_item_code)) > 0),
    CONSTRAINT sport_tasks_requirement_type_check CHECK (requirement_type IN ('count','duration')),
    CONSTRAINT sport_tasks_requirement_value_check CHECK (requirement_value > 0),
    CONSTRAINT sport_tasks_status_check CHECK (status IN ('active','closed'))
  );
  CREATE INDEX sport_tasks_creator_idx ON __SCHEMA__.sport_tasks (creator_identity_id, created_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX sport_tasks_year_semester_idx ON __SCHEMA__.sport_tasks (academic_year_id, semester_id) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.sport_task_deliveries (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    task_id uuid NOT NULL REFERENCES __SCHEMA__.sport_tasks(id),
    class_kind text NOT NULL,
    class_id uuid NOT NULL,
    expected_count integer NOT NULL DEFAULT 0,
    CONSTRAINT sport_task_deliveries_version_check CHECK (version >= 0),
    CONSTRAINT sport_task_deliveries_class_kind_check CHECK (class_kind IN ('admin','teaching')),
    CONSTRAINT sport_task_deliveries_expected_check CHECK (expected_count >= 0)
  );
  CREATE UNIQUE INDEX sport_task_deliveries_task_class_active_unique ON __SCHEMA__.sport_task_deliveries (task_id, class_kind, class_id) WHERE deleted_at IS NULL;
  CREATE INDEX sport_task_deliveries_class_idx ON __SCHEMA__.sport_task_deliveries (class_kind, class_id) WHERE deleted_at IS NULL;
  CREATE INDEX sport_task_deliveries_task_idx ON __SCHEMA__.sport_task_deliveries (task_id) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.sport_submissions (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    task_id uuid NOT NULL REFERENCES __SCHEMA__.sport_tasks(id),
    delivery_id uuid NOT NULL REFERENCES __SCHEMA__.sport_task_deliveries(id),
    student_id uuid NOT NULL REFERENCES __SCHEMA__.students(id),
    value integer NOT NULL,
    idempotency_key text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sport_submissions_version_check CHECK (version >= 0),
    CONSTRAINT sport_submissions_value_check CHECK (value > 0),
    CONSTRAINT sport_submissions_idempotency_check CHECK (length(btrim(idempotency_key)) > 0)
  );
  CREATE UNIQUE INDEX sport_submissions_student_key_active_unique ON __SCHEMA__.sport_submissions (student_id, idempotency_key) WHERE deleted_at IS NULL;
  CREATE INDEX sport_submissions_task_student_idx ON __SCHEMA__.sport_submissions (task_id, student_id, submitted_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX sport_submissions_student_time_idx ON __SCHEMA__.sport_submissions (student_id, submitted_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX sport_submissions_delivery_idx ON __SCHEMA__.sport_submissions (delivery_id) WHERE deleted_at IS NULL;
END
$migration$;
