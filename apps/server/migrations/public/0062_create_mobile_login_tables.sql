-- T-204：移动端登录与家长绑定三表（学生登录映射、监护关系、绑定码哈希）。
-- 约束口径见 docs/spec/17-mobile-h5.md 第 3.4 节；每孩监护未解除上限由应用层校验（绑定入口）。
DO $migration$ BEGIN

CREATE TABLE public.student_logins (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  school_id uuid NOT NULL REFERENCES public.orgs(id),
  student_no varchar(64) NOT NULL,
  user_id uuid NOT NULL REFERENCES public.users(id),
  student_index_id uuid NOT NULL REFERENCES public.student_index(id),
  sync_state text NOT NULL DEFAULT 'ready',
  CONSTRAINT student_logins_version_check CHECK (version >= 0),
  CONSTRAINT student_logins_values CHECK (
    length(btrim(student_no)) > 0 AND sync_state IN ('ready', 'stale')
  )
);
CREATE UNIQUE INDEX student_logins_active_unique
  ON public.student_logins (school_id, student_no)
  WHERE deleted_at IS NULL;
CREATE INDEX student_logins_user_idx
  ON public.student_logins (user_id) WHERE deleted_at IS NULL;
CREATE INDEX student_logins_index_idx
  ON public.student_logins (student_index_id) WHERE deleted_at IS NULL;

CREATE TABLE public.guardian_links (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  user_id uuid NOT NULL REFERENCES public.users(id),
  student_index_id uuid NOT NULL REFERENCES public.student_index(id),
  relation text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT guardian_links_version_check CHECK (version >= 0),
  CONSTRAINT guardian_links_values CHECK (relation IN ('father', 'mother', 'other')),
  CONSTRAINT guardian_links_revoked_check CHECK (revoked_at IS NULL OR revoked_at >= verified_at)
);
CREATE UNIQUE INDEX guardian_links_active_unique
  ON public.guardian_links (user_id, student_index_id)
  WHERE deleted_at IS NULL;
CREATE INDEX guardian_links_index_idx
  ON public.guardian_links (student_index_id) WHERE deleted_at IS NULL;

CREATE TABLE public.bind_codes (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 0,
  student_index_id uuid NOT NULL REFERENCES public.student_index(id),
  code_hash varchar(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CONSTRAINT bind_codes_version_check CHECK (version >= 0),
  CONSTRAINT bind_codes_hash_check CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT bind_codes_revoked_check CHECK (revoked_at IS NULL OR revoked_at < expires_at)
);
CREATE UNIQUE INDEX bind_codes_active_unique
  ON public.bind_codes (student_index_id)
  WHERE deleted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX bind_codes_index_idx
  ON public.bind_codes (student_index_id) WHERE deleted_at IS NULL;
END $migration$;
