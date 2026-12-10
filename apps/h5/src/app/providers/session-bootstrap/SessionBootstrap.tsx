import { Button, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router";
import { ApiError } from "../../../shared/api/api-error";
import { restoreSession } from "../../../shared/hooks/restore-session";
import { useSession } from "../../../shared/stores/session";
import "./SessionBootstrap.css";

// 骨架阶段：恢复会话；已登录且已选身份进首页，未选身份直接渲染子路由（选择页在身份链路任务中补齐）。
export function SessionBootstrap({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const { pathname } = useLocation();
  const token = useSession((s) => s.accessToken);
  const currentIdentity = useSession((s) => s.currentIdentity);
  useEffect(() => {
    let active = true;
    void attempt;
    setState("loading");
    restoreSession().then(
      () => {
        if (active) setState("ready");
      },
      (error) => {
        if (!active) return;
        setState(
          error instanceof ApiError && error.status === 401 ? "ready" : "error",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  if (state === "loading")
    return (
      <main className="h5-session-bootstrap" role="status">
        <Spinner />
        <p>正在恢复登录状态…</p>
      </main>
    );
  if (state === "error")
    return (
      <main className="h5-session-bootstrap" role="alert">
        <p>暂时无法恢复登录状态，请检查网络后重试。</p>
        <Button onPress={() => setAttempt((n) => n + 1)}>重试</Button>
      </main>
    );
  if (!token && pathname !== "/login" && pathname !== "/upgrade-browser")
    return <Navigate to="/login" replace />;
  if (token && currentIdentity && pathname === "/login")
    return <Navigate to="/" replace />;
  return children;
}
