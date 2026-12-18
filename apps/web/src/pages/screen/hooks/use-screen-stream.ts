import {
  type RopeScreenStreamEvent,
  ropeScreenStreamEventSchema,
} from "@smart-sport/contracts";
import { useCallback, useEffect, useRef, useState } from "react";

const TOKEN_KEY = "rope-screen-token";

/** 一体机刷新可续连：screen_token 存 sessionStorage（本标签页有效），不进 localStorage 长期留存。 */
export function loadScreenToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveScreenToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // 隐私模式等无存储环境：退回内存态，本页仍可工作。
  }
}

/**
 * 免登大屏 SSE 订阅（T-237）：
 * - 无令牌：连 /stream 取 waiting（含 pairCode），服务端保活并在配对后推 authorized；
 * - 收到 authorized：保存令牌、关闭 waiting 流、改连带令牌的正式流取 snapshot；
 * - 有令牌：直接连正式流；收到 revoked：清令牌回 waiting；
 * - 流断开（服务端关闭/网络抖动）：等待 2 秒以新一轮状态重连（waiting 取新码、live 重取快照）。
 * 用 EventSource 而非 fetch：免登接口不需要 Authorization 头，浏览器自动重连也由其托管。
 * T-240：传入 pkRoomId 时，正式流改连带 pkRoomId 的公开 PK 聚合流
 * （服务端凭 screen_token 校验本场次属该房参赛席，事件只含聚合快照）。
 */
export function useScreenStream(
  pkRoomId?: string | null,
  options?: { enabled?: boolean },
) {
  const enabled = options?.enabled ?? true;
  const [token, setToken] = useState<string | null>(() => loadScreenToken());
  const [events, setEvents] = useState<RopeScreenStreamEvent[]>([]);
  const [connection, setConnection] = useState<"waiting" | "live" | "closed">(
    "waiting",
  );
  const timerRef = useRef<number | null>(null);

  const push = useCallback((event: RopeScreenStreamEvent) => {
    setEvents((prev) => {
      // snapshot 全量覆盖，waiting 只留最新码，增量事件追加（上限 200 防内存膨胀）。
      if (event.type === "snapshot") return [event];
      if (event.type === "pk-snapshot") return [event];
      if (event.type === "waiting")
        return [...prev.filter((e) => e.type !== "waiting"), event];
      return [...prev.slice(-199), event];
    });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 首轮连接，令牌变化由 authorized/revoked 分支内部重连
  useEffect(() => {
    if (!enabled) return;
    let source: EventSource | null = null;
    let disposed = false;
    const connect = (currentToken: string | null) => {
      if (disposed) return;
      const base = pkRoomId
        ? `/api/v1/screen/stream?screen_token=${encodeURIComponent(currentToken ?? "")}&pkRoomId=${encodeURIComponent(pkRoomId)}`
        : currentToken
          ? `/api/v1/screen/stream?screen_token=${encodeURIComponent(currentToken)}`
          : "/api/v1/screen/stream";
      const url = base;
      source = new EventSource(url);
      source.onopen = () => setConnection(currentToken ? "live" : "waiting");
      const handleMessage = (message: MessageEvent<string>) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(message.data);
        } catch {
          return;
        }
        const checked = ropeScreenStreamEventSchema.safeParse(parsed);
        if (!checked.success) return;
        const event = checked.data;
        push(event);
        if (event.type === "authorized") {
          saveScreenToken(event.screenToken);
          setToken(event.screenToken);
          source?.close();
          if (!disposed) connect(event.screenToken);
        } else if (event.type === "revoked") {
          saveScreenToken(null);
          setToken(null);
          source?.close();
          if (!disposed) connect(null);
        }
      };
      source.onmessage = handleMessage;
      // 服务端 @Sse() 按事件名发 `event: waiting / authorized / snapshot / ...`，
      // 浏览器 EventSource 的 onmessage 只收未命名事件，必须显式监听具名事件。
      for (const name of [
        "waiting",
        "authorized",
        "snapshot",
        "control",
        "telemetry",
        "attendance",
        "remote",
        "revoked",
        "pk-snapshot",
        "pk-room",
      ]) {
        source.addEventListener(name, handleMessage as EventListener);
      }
      source.onerror = () => {
        // EventSource 会自动重连；服务端主动 complete 后 readyState=CLOSED 时手动重连取新状态。
        if (source?.readyState === EventSource.CLOSED && !disposed) {
          timerRef.current = window.setTimeout(
            () => connect(currentToken),
            2000,
          );
        }
        setConnection("closed");
      };
    };
    connect(token);
    return () => {
      disposed = true;
      source?.close();
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
    // token 变化已由 authorized/revoked 分支内部重连，这里只跑首轮。
  }, [pkRoomId, enabled]);
  return { token, events, connection };
}
