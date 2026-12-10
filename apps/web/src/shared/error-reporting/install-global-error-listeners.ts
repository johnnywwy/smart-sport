import type { ClientErrorReport } from "@smart-sport/contracts";
import { reportClientError } from "./report-client-error";

function route() {
  return window.location.pathname.slice(0, 200);
}

function toReport(
  kind: ClientErrorReport["kind"],
  message: string,
  stack?: string,
): ClientErrorReport {
  return {
    kind,
    message: message.slice(0, 500) || "未知错误",
    ...(stack ? { stack: stack.slice(0, 4000) } : {}),
    route: route(),
    userAgent: navigator.userAgent.slice(0, 300),
    occurredAt: new Date().toISOString(),
  };
}

/** 全局监听只做上报，不拦截默认行为；返回卸载函数供测试与热更新清理。 */
export function installGlobalErrorListeners(
  target: Pick<Window, "addEventListener" | "removeEventListener"> = window,
) {
  const onError = (event: ErrorEvent) => {
    reportClientError(
      toReport("window", event.message || "窗口错误", event.error?.stack),
    );
  };
  const onUnhandled = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "未捕获的异步错误";
    const stack = reason instanceof Error ? reason.stack : undefined;
    reportClientError(toReport("promise", message, stack));
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onUnhandled);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onUnhandled);
  };
}
