-- 全局作用域功能开关的 target_id 恒为 NULL，PostgreSQL 普通唯一索引不会拦截重复 NULL。
-- 补充全局部分唯一索引，保证同一 app_code + feature_code 在全局仅有一条有效开关记录。
CREATE UNIQUE INDEX IF NOT EXISTS feature_toggles_global_unique
  ON public.feature_toggles(app_code, feature_code)
  WHERE scope = 'global' AND target_id IS NULL AND deleted_at IS NULL;
