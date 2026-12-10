import { beforeEach, describe, expect, it } from "vitest";
import { useSession } from "./session";

describe("H5 会话 store", () => {
  beforeEach(() => {
    useSession.getState().clearSession();
  });

  it("登录后递增 generation 并清空旧身份", () => {
    const before = useSession.getState().generation;
    useSession.getState().startSession("token-a");
    const state = useSession.getState();
    expect(state.accessToken).toBe("token-a");
    expect(state.generation).toBe(before + 1);
    expect(state.currentIdentity).toBeNull();
  });

  it("旧 generation 的刷新结果被忽略", () => {
    useSession.getState().startSession("token-a");
    const gen = useSession.getState().generation;
    useSession.getState().clearSession();
    useSession.getState().refreshToken("stale", gen);
    expect(useSession.getState().accessToken).toBeNull();
  });
});
