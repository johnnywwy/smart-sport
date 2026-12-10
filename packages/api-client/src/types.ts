import type { AuthClient } from "@smart-sport/contracts";
import type { ApiError } from "./api-error.js";

export type Parser<T> = { parse: (input: unknown) => T };
export type SessionSnapshot = {
  accessToken: string | null;
  generation: number;
};
export type ApiClientOptions = {
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** 会话所属端：刷新请求按此声明读取对应 Cookie；缺省 admin。 */
  client?: AuthClient;
  session: {
    get: () => SessionSnapshot;
    refreshToken: (token: string, generation: number) => void;
    clear: () => void;
  };
  onError?: (error: ApiError) => void;
  onUnauthenticated?: () => void;
  onIdentityChanged?: () => void;
  onVersion?: (version: string) => void;
};

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** 文件上传等非 JSON 请求体；与 body 互斥。 */
  formData?: FormData;
  signal?: AbortSignal;
  // 公共认证接口显式关闭令牌注入与自动刷新。
  auth?: boolean;
  // 表单打开时生成一次，重复提交与刷新重试复用同一个键。
  idempotencyKey?: string;
  notify?: boolean;
};
