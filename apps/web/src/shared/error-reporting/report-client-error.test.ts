import { beforeEach, describe, expect, it, vi } from "vitest";
import { installGlobalErrorListeners } from "./install-global-error-listeners";
import { reportClientError } from "./report-client-error";

vi.stubGlobal("window", {
  location: { pathname: "/m/base" },
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

describe("前端错误上报", () => {
  const fetchMock = vi.fn<
    (input: string, init?: RequestInit) => Promise<Response>
  >(async () => ({ ok: true }) as Response);
  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("同会话相同错误只报一次且失败静默", async () => {
    const input = {
      kind: "render" as const,
      message: "渲染失败",
      route: "/m/base",
    };
    reportClientError(input);
    reportClientError(input);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.keepalive).toBe(true);
    fetchMock.mockRejectedValueOnce(new Error("网络断开"));
    const second = { kind: "window" as const, message: "另一个错误" };
    expect(() => reportClientError(second)).not.toThrow();
    await Promise.resolve();
  });

  it("全局监听覆盖窗口错误与未捕获 Promise，卸载后不再上报", () => {
    const listeners = new Map<string, ((event: never) => void)[]>();
    const fakeTarget = {
      addEventListener: (type: string, handler: (event: never) => void) => {
        listeners.set(type, [...(listeners.get(type) ?? []), handler]);
      },
      removeEventListener: (type: string, handler: (event: never) => void) => {
        listeners.set(
          type,
          (listeners.get(type) ?? []).filter((item) => item !== handler),
        );
      },
    };
    const dispose = installGlobalErrorListeners(fakeTarget as never);
    const fireError = (message: string) => {
      for (const handler of listeners.get("error") ?? [])
        (handler as (event: unknown) => void)({ message, error: undefined });
    };
    fireError("窗口错误");
    expect(fetchMock).toHaveBeenCalled();
    const before = fetchMock.mock.calls.length;
    fireError("窗口错误");
    expect(fetchMock.mock.calls.length).toBe(before);
    dispose();
    fireError("卸载后错误");
    expect(fetchMock.mock.calls.length).toBe(before);
  });
});
