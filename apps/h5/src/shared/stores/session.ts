import type { IdentitySummary } from "@smart-sport/contracts";
import { create } from "zustand";

type SessionState = {
  accessToken: string | null;
  generation: number;
  restoredFromRefresh: boolean;
  mustChangePassword: boolean | null;
  identityCount: number | null;
  currentIdentity: IdentitySummary | null;
  setLoginContext: (mustChangePassword: boolean, identityCount: number) => void;
  startSession: (accessToken: string) => void;
  selectIdentity: (
    accessToken: string,
    currentIdentity: IdentitySummary,
    options?: { restored?: boolean },
  ) => void;
  refreshToken: (accessToken: string, generation: number) => void;
  clearSession: () => void;
};

// 与后台同一口径：不持久化令牌；每次登录、选身份或退出都使在途请求 generation 失效。
export const useSession = create<SessionState>((set) => ({
  accessToken: null,
  generation: 0,
  restoredFromRefresh: false,
  mustChangePassword: null,
  identityCount: null,
  currentIdentity: null,
  setLoginContext: (mustChangePassword, identityCount) =>
    set({ mustChangePassword, identityCount }),
  startSession: (accessToken) =>
    set((state) => ({
      accessToken,
      generation: state.generation + 1,
      restoredFromRefresh: false,
      mustChangePassword: null,
      identityCount: null,
      currentIdentity: null,
    })),
  selectIdentity: (accessToken, currentIdentity, options) =>
    set((state) => ({
      accessToken,
      currentIdentity,
      generation: state.generation + 1,
      restoredFromRefresh: options?.restored === true,
      mustChangePassword: false,
    })),
  refreshToken: (accessToken, generation) =>
    set((state) => (state.generation === generation ? { accessToken } : state)),
  clearSession: () =>
    set((state) => ({
      accessToken: null,
      generation: state.generation + 1,
      restoredFromRefresh: false,
      mustChangePassword: null,
      identityCount: null,
      currentIdentity: null,
    })),
}));
