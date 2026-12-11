import { createApiClient } from "@smart-sport/api-client";
import { useApiEvents } from "../stores/api-events";
import { useSession } from "../stores/session";

// 移动端固定以 mobile 端会话运行；刷新按端读取 mobile 的 Cookie。
export const apiClient = createApiClient({
  client: "mobile",
  session: {
    get: useSession.getState,
    refreshToken: (token, generation) =>
      useSession.getState().refreshToken(token, generation),
    clear: () => useSession.getState().clearSession(),
  },
  onError: (error) => {
    if (!error.fields) useApiEvents.getState().notifyError(error.message);
  },
  onUnauthenticated: () => {
    useApiEvents.getState().notifyError("登录已过期，请重新登录", "会话已失效");
    useApiEvents.getState().navigate("login");
  },
  onIdentityChanged: () => {
    useApiEvents.getState().navigate("home");
  },
});
