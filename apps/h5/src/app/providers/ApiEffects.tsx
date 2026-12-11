import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useApiEvents } from "../../shared/stores/api-events";
import { ApiNoticeToast } from "./api-notice-toast/ApiNoticeToast";

// 把共享层发出的导航意图落到路由上，并渲染统一的右上角提示。
export function ApiEffects() {
  const navigate = useNavigate();
  const target = useApiEvents((s) => s.navigateTo);
  useEffect(() => {
    if (!target) return;
    useApiEvents.getState().consumeNavigate();
    void navigate(target === "login" ? "/login" : "/", { replace: true });
  }, [navigate, target]);
  return <ApiNoticeToast />;
}
