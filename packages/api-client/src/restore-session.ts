import { authSessionSchema } from "@smart-sport/contracts";
import type { ApiRequestOptions, Parser } from "./types.js";

type SessionIdentity = NonNullable<
  ReturnType<typeof authSessionSchema.parse>["currentIdentity"]
>;

export type RestorableSessionState = {
  accessToken: string | null;
  generation: number;
  mustChangePassword: boolean | null;
  selectIdentity: (
    accessToken: string,
    identity: SessionIdentity,
    options?: { restored?: boolean },
  ) => void;
  setLoginContext: (mustChangePassword: boolean, identityCount: number) => void;
};

export type SessionRestorerDeps = {
  apiClient: {
    refresh: (silent?: boolean) => Promise<unknown>;
    request: <T>(
      path: string,
      parser: Parser<T>,
      options?: ApiRequestOptions,
    ) => Promise<T>;
  };
  getSession: () => RestorableSessionState;
};

/** 跨端（Web / H5）统一的静默会话恢复：合并并发恢复请求并校验代际防竞态。 */
export function createSessionRestorer({
  apiClient,
  getSession,
}: SessionRestorerDeps) {
  let restoring: Promise<void> | undefined;
  return function restoreSession() {
    const current = getSession();
    if (current.accessToken && current.mustChangePassword !== null) {
      return Promise.resolve();
    }
    if (restoring) return restoring;
    restoring = (async () => {
      if (!getSession().accessToken) await apiClient.refresh(true);
      const generation = getSession().generation;
      const result = await apiClient.request(
        "/api/v1/auth/session",
        authSessionSchema,
        { notify: false },
      );
      if (getSession().generation !== generation) return;
      const token = getSession().accessToken;
      if (result.currentIdentity && token) {
        getSession().selectIdentity(token, result.currentIdentity, {
          restored: true,
        });
      }
      getSession().setLoginContext(
        result.mustChangePassword,
        result.identityCount,
      );
    })().finally(() => {
      restoring = undefined;
    });
    return restoring;
  };
}
