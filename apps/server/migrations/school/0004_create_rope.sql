DO $migration$
BEGIN
  CREATE TABLE __SCHEMA__.rope_boxes (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    box_code text NOT NULL,
    name text NOT NULL,
    location text,
    capacity integer NOT NULL DEFAULT 0,
    CONSTRAINT rope_boxes_version_check CHECK (version >= 0),
    CONSTRAINT rope_boxes_code_check CHECK (length(btrim(box_code)) > 0),
    CONSTRAINT rope_boxes_name_check CHECK (length(btrim(name)) > 0),
    CONSTRAINT rope_boxes_capacity_check CHECK (capacity >= 0)
  );
  CREATE UNIQUE INDEX rope_boxes_code_active_unique ON __SCHEMA__.rope_boxes (box_code) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.rope_devices (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    device_sn text NOT NULL,
    qr_token text NOT NULL,
    rfid_uid text,
    device_kind text NOT NULL,
    ownership text NOT NULL,
    box_id uuid REFERENCES __SCHEMA__.rope_boxes(id),
    slot_no integer,
    owner_student_id uuid REFERENCES __SCHEMA__.students(id),
    dock_status text NOT NULL DEFAULT 'undocked',
    status text NOT NULL DEFAULT 'idle',
    battery integer,
    last_seen_at timestamptz,
    CONSTRAINT rope_devices_version_check CHECK (version >= 0),
    CONSTRAINT rope_devices_sn_check CHECK (length(btrim(device_sn)) > 0),
    CONSTRAINT rope_devices_qr_check CHECK (length(btrim(qr_token)) > 0),
    CONSTRAINT rope_devices_kind_check CHECK (device_kind IN ('hardware', 'phone_sim')),
    CONSTRAINT rope_devices_ownership_check CHECK (ownership IN ('school_pool', 'personal')),
    CONSTRAINT rope_devices_owner_check CHECK (
      (ownership = 'personal' AND owner_student_id IS NOT NULL)
      OR (ownership = 'school_pool' AND owner_student_id IS NULL)
    ),
    CONSTRAINT rope_devices_dock_check CHECK (dock_status IN ('docked', 'undocked')),
    CONSTRAINT rope_devices_status_check CHECK (status IN ('idle', 'in_use', 'low_battery', 'offline', 'maintenance')),
    CONSTRAINT rope_devices_battery_check CHECK (battery IS NULL OR (battery >= 0 AND battery <= 100)),
    CONSTRAINT rope_devices_slot_check CHECK (slot_no IS NULL OR slot_no >= 1)
  );
  CREATE UNIQUE INDEX rope_devices_sn_active_unique ON __SCHEMA__.rope_devices (device_sn) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX rope_devices_qr_active_unique ON __SCHEMA__.rope_devices (qr_token) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX rope_devices_rfid_active_unique ON __SCHEMA__.rope_devices (rfid_uid) WHERE deleted_at IS NULL AND rfid_uid IS NOT NULL;
  CREATE INDEX rope_devices_box_idx ON __SCHEMA__.rope_devices (box_id, slot_no) WHERE deleted_at IS NULL;
  CREATE INDEX rope_devices_owner_idx ON __SCHEMA__.rope_devices (owner_student_id) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.rope_sessions (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    academic_year_id uuid NOT NULL,
    semester_id uuid NOT NULL,
    session_type text NOT NULL DEFAULT 'practice',
    title text NOT NULL,
    mode text NOT NULL DEFAULT 'free',
    target_value integer,
    class_ids uuid[] NOT NULL DEFAULT '{}',
    pk_room_id uuid,
    competition_rule jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'draft',
    server_start_at timestamptz,
    ended_at timestamptz,
    CONSTRAINT rope_sessions_version_check CHECK (version >= 0),
    CONSTRAINT rope_sessions_title_check CHECK (length(btrim(title)) > 0),
    CONSTRAINT rope_sessions_type_check CHECK (session_type IN ('practice', 'test', 'competition')),
    CONSTRAINT rope_sessions_mode_check CHECK (mode IN ('countdown_60', 'countdown_120', 'free', 'target_count')),
    CONSTRAINT rope_sessions_target_check CHECK (target_value IS NULL OR target_value > 0),
    CONSTRAINT rope_sessions_status_check CHECK (status IN ('draft', 'ready', 'running', 'paused', 'finished', 'locked')),
    CONSTRAINT rope_sessions_time_check CHECK (ended_at IS NULL OR server_start_at IS NULL OR ended_at >= server_start_at)
  );
  CREATE INDEX rope_sessions_year_idx ON __SCHEMA__.rope_sessions (academic_year_id, semester_id, status) WHERE deleted_at IS NULL;
  CREATE INDEX rope_sessions_pk_idx ON __SCHEMA__.rope_sessions (pk_room_id) WHERE deleted_at IS NULL AND pk_room_id IS NOT NULL;

  CREATE TABLE __SCHEMA__.rope_session_attendances (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    session_id uuid NOT NULL REFERENCES __SCHEMA__.rope_sessions(id),
    student_id uuid NOT NULL REFERENCES __SCHEMA__.students(id),
    status text NOT NULL DEFAULT 'present',
    method text NOT NULL DEFAULT 'manual',
    photo_file_id uuid,
    confirmed_by uuid,
    CONSTRAINT rope_session_attendances_version_check CHECK (version >= 0),
    CONSTRAINT rope_session_attendances_status_check CHECK (status IN ('present', 'late', 'leave', 'absent')),
    CONSTRAINT rope_session_attendances_method_check CHECK (method IN ('photo_face', 'manual'))
  );
  CREATE UNIQUE INDEX rope_attendances_session_student_active_unique ON __SCHEMA__.rope_session_attendances (session_id, student_id) WHERE deleted_at IS NULL;
  CREATE INDEX rope_attendances_student_idx ON __SCHEMA__.rope_session_attendances (student_id, created_at DESC) WHERE deleted_at IS NULL;

  CREATE TABLE __SCHEMA__.rope_device_leases (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    device_id uuid NOT NULL REFERENCES __SCHEMA__.rope_devices(id),
    student_id uuid NOT NULL REFERENCES __SCHEMA__.students(id),
    session_id uuid REFERENCES __SCHEMA__.rope_sessions(id),
    bind_method text NOT NULL,
    bound_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    released_at timestamptz,
    release_reason text,
    CONSTRAINT rope_device_leases_version_check CHECK (version >= 0),
    CONSTRAINT rope_device_leases_method_check CHECK (bind_method IN ('face_rfid', 'face_qr', 'manual_qr', 'auto_order', 'phone_sim')),
    CONSTRAINT rope_device_leases_reason_check CHECK (
      release_reason IS NULL
      OR release_reason IN ('session_ended', 'docked_in_box', 'timeout', 'reassigned', 'manual')
    ),
    CONSTRAINT rope_device_leases_released_check CHECK (
      (released_at IS NULL AND release_reason IS NULL)
      OR (released_at IS NOT NULL AND release_reason IS NOT NULL)
    ),
    CONSTRAINT rope_device_leases_expire_check CHECK (expires_at > bound_at)
  );
  CREATE UNIQUE INDEX rope_leases_device_active_unique ON __SCHEMA__.rope_device_leases (device_id) WHERE deleted_at IS NULL AND released_at IS NULL;
  CREATE UNIQUE INDEX rope_leases_session_student_active_unique ON __SCHEMA__.rope_device_leases (session_id, student_id) WHERE deleted_at IS NULL AND released_at IS NULL AND session_id IS NOT NULL;
  CREATE INDEX rope_leases_student_idx ON __SCHEMA__.rope_device_leases (student_id, bound_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX rope_leases_expiry_idx ON __SCHEMA__.rope_device_leases (expires_at) WHERE deleted_at IS NULL AND released_at IS NULL;

  CREATE TABLE __SCHEMA__.rope_session_records (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 0,
    session_id uuid NOT NULL REFERENCES __SCHEMA__.rope_sessions(id),
    student_id uuid NOT NULL REFERENCES __SCHEMA__.students(id),
    device_id uuid REFERENCES __SCHEMA__.rope_devices(id),
    jumps integer NOT NULL DEFAULT 0,
    trips integer NOT NULL DEFAULT 0,
    duration_sec integer NOT NULL DEFAULT 0,
    rpm_avg integer,
    rpm_peak integer,
    rank integer,
    synced_score_id uuid,
    synced_submission_id uuid,
    CONSTRAINT rope_session_records_version_check CHECK (version >= 0),
    CONSTRAINT rope_session_records_jumps_check CHECK (jumps >= 0),
    CONSTRAINT rope_session_records_trips_check CHECK (trips >= 0),
    CONSTRAINT rope_session_records_duration_check CHECK (duration_sec >= 0),
    CONSTRAINT rope_session_records_rank_check CHECK (rank IS NULL OR rank >= 1)
  );
  CREATE UNIQUE INDEX rope_records_session_student_active_unique ON __SCHEMA__.rope_session_records (session_id, student_id) WHERE deleted_at IS NULL;
  CREATE INDEX rope_records_student_idx ON __SCHEMA__.rope_session_records (student_id, created_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX rope_records_session_idx ON __SCHEMA__.rope_session_records (session_id, jumps DESC) WHERE deleted_at IS NULL;
END
$migration$;
