import {
  type ChangePasswordRequest,
  changePasswordRequestSchema,
  emailCodeRequestSchema,
  emptyResultSchema,
  type LoginRequest,
  loginRequestSchema,
  loginResponseSchema,
  type ResetPasswordRequest,
  resetPasswordRequestSchema,
} from "@smart-sport/contracts";
import { SessionChangedError } from "../api/api-error";
import { apiClient } from "../api/client";
import { useSession } from "../stores/session";

export async function loginAccount(
  input: Omit<LoginRequest, "client"> & { client?: LoginRequest["client"] },
) {
  const generation = useSession.getState().generation;
  const result = await apiClient.request(
    "/api/v1/auth/login",
    loginResponseSchema,
    {
      method: "POST",
      // 后台登录固定声明 admin 端；移动端登录在 H5 内显式传 mobile。
      body: loginRequestSchema.parse({ client: "admin", ...input }),
      auth: false,
    },
  );
  if (useSession.getState().generation !== generation)
    throw new SessionChangedError();
  useSession.getState().startSession(result.accessToken);
  useSession
    .getState()
    .setLoginContext(result.mustChangePassword, result.identityCount);
  if (result.selectedIdentity)
    useSession
      .getState()
      .selectIdentity(result.accessToken, result.selectedIdentity);
  return result.mustChangePassword
    ? "/change-password"
    : result.selectedIdentity
      ? "/modules"
      : "/select-org";
}
export async function changeAccountPassword(
  input: Omit<ChangePasswordRequest, "client"> & {
    client?: ChangePasswordRequest["client"];
  },
) {
  const generation = useSession.getState().generation;
  await apiClient.request("/api/v1/auth/change-password", emptyResultSchema, {
    method: "POST",
    // 后台改密固定声明 admin 端；移动端改密在 H5 内显式传 mobile。
    body: changePasswordRequestSchema.parse({ client: "admin", ...input }),
  });
  await apiClient.refresh();
  if (useSession.getState().generation !== generation)
    throw new SessionChangedError();
  useSession
    .getState()
    .setLoginContext(false, useSession.getState().identityCount ?? 0);
}
export async function logoutAccount() {
  try {
    await apiClient.request("/api/v1/auth/logout", emptyResultSchema, {
      method: "POST",
      auth: false,
      notify: false,
    });
  } finally {
    useSession.getState().clearSession();
  }
}

export async function sendResetPasswordCode(email: string) {
  await apiClient.request("/api/v1/auth/email-code", emptyResultSchema, {
    method: "POST",
    body: emailCodeRequestSchema.parse({ email, purpose: "reset_password" }),
    auth: false,
    notify: false,
  });
}

export async function resetAccountPassword(input: ResetPasswordRequest) {
  await apiClient.request("/api/v1/auth/reset-password", emptyResultSchema, {
    method: "POST",
    body: resetPasswordRequestSchema.parse(input),
    auth: false,
    notify: false,
  });
}
