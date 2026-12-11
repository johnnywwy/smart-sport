import { emptyResultSchema } from "@smart-sport/contracts";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

/** 修改密码：规则与后台一致（spec 01），请求按移动端 Cookie 读取会话。 */
export function useChangeMobilePassword() {
  return useMutation({
    mutationFn: (input: { oldPassword: string; newPassword: string }) =>
      apiClient.request("/api/v1/auth/change-password", emptyResultSchema, {
        method: "POST",
        body: { ...input, client: "mobile" },
      }),
  });
}

/** 退出移动端会话：只清移动端 Cookie，不影响后台会话。 */
export function useMobileLogout() {
  return useMutation({
    mutationFn: () =>
      apiClient.request("/api/v1/auth/logout", emptyResultSchema, {
        method: "POST",
        body: { client: "mobile" },
      }),
  });
}
