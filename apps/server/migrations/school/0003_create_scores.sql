DO $migration$
BEGIN
  CREATE TABLE __SCHEMA__.score_items (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    sport_item_code text NOT NULL,
    unit text NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    sort integer NOT NULL DEFAULT 0,
    CONSTRAINT score_items_version_check CHECK (version >= 0),
    CONSTRAINT score_items_code_check CHECK (length(btrim(sport_item_code)) > 0),
    CONSTRAINT score_items_unit_check CHECK (length(btrim(unit)) > 0),
    CONSTRAINT score_items_enabled_check CHECK (enabled IN (true, false))
  );
  CREATE UNIQUE INDEX score_items_code_active_unique ON __SCHEMA__.score_items (sport_item_code) WHERE deleted_at IS NULL;
  CREATE INDEX score_items_enabled_idx ON __SCHEMA__.score_items (enabled, sort) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.score_standards (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    sport_item_code text NOT NULL,
    gender integer NOT NULL,
    stage_label text NOT NULL,
    segments jsonb NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT score_standards_version_check CHECK (version >= 0),
    CONSTRAINT score_standards_gender_check CHECK (gender IN (0, 1, 2)),
    CONSTRAINT score_standards_stage_check CHECK (length(btrim(stage_label)) > 0)
  );
  CREATE UNIQUE INDEX score_standards_key_active_unique ON __SCHEMA__.score_standards (sport_item_code, gender, stage_label) WHERE deleted_at IS NULL;
  CREATE INDEX score_standards_item_idx ON __SCHEMA__.score_standards (sport_item_code, gender) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.score_records (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    student_id uuid NOT NULL REFERENCES __SCHEMA__.students(id),
    academic_year_id uuid NOT NULL,
    semester_id uuid NOT NULL,
    sport_item_code text NOT NULL,
    raw_value double precision NOT NULL,
    unit text NOT NULL,
    score integer,
    level text,
    published boolean NOT NULL DEFAULT false,
    recorder_identity_id uuid NOT NULL,
    recorder_name text,
    CONSTRAINT score_records_version_check CHECK (version >= 0),
    CONSTRAINT score_records_raw_check CHECK (raw_value >= 0),
    CONSTRAINT score_records_score_check CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
    CONSTRAINT score_records_level_check CHECK (level IS NULL OR level IN ('excellent','good','pass','fail')),
    CONSTRAINT score_records_score_level_check CHECK ((score IS NULL AND level IS NULL) OR (score IS NOT NULL AND level IS NOT NULL))
  );
  CREATE UNIQUE INDEX score_records_student_item_year_active_unique ON __SCHEMA__.score_records (student_id, academic_year_id, sport_item_code) WHERE deleted_at IS NULL;
  CREATE INDEX score_records_student_year_idx ON __SCHEMA__.score_records (student_id, academic_year_id, published) WHERE deleted_at IS NULL;
  CREATE INDEX score_records_year_item_idx ON __SCHEMA__.score_records (academic_year_id, sport_item_code, published) WHERE deleted_at IS NULL;
  CREATE INDEX score_records_recorder_idx ON __SCHEMA__.score_records (recorder_identity_id, created_at DESC) WHERE deleted_at IS NULL;
END
$migration$;
