DO $migration$ BEGIN
CREATE TABLE public.feature_toggles (
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid,
 updated_by uuid,
 deleted_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 scope text NOT NULL,
 target_id uuid,
 app_code varchar(32) NOT NULL,
 feature_code varchar(32) NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 CONSTRAINT feature_toggles_values CHECK (
  version >= 0
  AND scope IN ('global','school','org')
  AND ((scope = 'global' AND target_id IS NULL)
       OR (scope IN ('school','org') AND target_id IS NOT NULL))
 ),
 CONSTRAINT feature_toggles_target_fk FOREIGN KEY (target_id) REFERENCES public.orgs(id)
);
CREATE UNIQUE INDEX feature_toggles_scope_unique
 ON public.feature_toggles(scope, target_id, app_code, feature_code)
 WHERE deleted_at IS NULL;
CREATE INDEX feature_toggles_app_idx
 ON public.feature_toggles(app_code, feature_code)
 WHERE deleted_at IS NULL;
END $migration$;
