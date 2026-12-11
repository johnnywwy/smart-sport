-- T-052：放行代理商授权到期前 7 天续期待办类型（旧取值保持兼容）。
DO $migration$ BEGIN
ALTER TABLE public.todos DROP CONSTRAINT todos_values;
ALTER TABLE public.todos ADD CONSTRAINT todos_values CHECK (
  type IN ('transfer_confirm','promotion_confirm','subscription_review','tenant_delivery_confirm','agent_grant_renewal')
  AND status IN ('pending','approved','rejected','cancelled','expired')
  AND length(btrim(title)) > 0
  AND length(btrim(required_permission)) > 0
  AND length(btrim(ref_type)) > 0
  AND jsonb_typeof(payload) = 'object'
  AND version >= 0
);
END $migration$;
