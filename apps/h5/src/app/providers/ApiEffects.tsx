import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useApiEvents } from "../../shared/stores/api-events";
import { useSession } from "../../shared/stores/session";
import { ApiNoticeToast } from "./api-notice-toast/ApiNoticeToast";

// 把共享层发出的导航意图落到路由上，身份或会话代际切换时清空全部缓存，并渲染统一提示。
export function ApiEffects() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const target = useApiEvents((s) => s.navigateTo);
  useEffect(
    () =>
      useSession.subscribe((state, previous) => {
        if (
          state.generation !== previous.generation ||
          state.currentIdentity?.id !== previous.currentIdentity?.id
        ) {
          queryClient.clear();
        }
      }),
    [queryClient],
  );
  useEffect(() => {
    if (!target) return;
    useApiEvents.getState().consumeNavigate();
    void navigate(target === "login" ? "/login" : "/", { replace: true });
  }, [navigate, target]);
  return <ApiNoticeToast />;
}
