import {
  bindCodeResponseSchema,
  ropeDeviceListSchema,
  todoApproveSchema,
  todoListSchema,
  todoRejectSchema,
  todoSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function keys() {
  const s = useSession.getState();
  return [
    s.generation,
    s.currentIdentity?.id,
    s.currentIdentity?.orgId,
  ] as const;
}

/** 当前身份待办列表（spec 11 全局登录接口，无权限要求，仅返回本身份可处理的待办）。 */
export function useMobileTodos(enabled = true) {
  const [generation, identityId] = keys();
  return useQuery({
    queryKey: ["mobile", generation, identityId, "todos"],
    enabled: enabled && Boolean(identityId),
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/todos?tab=pending&page=1&pageSize=20",
        todoListSchema,
        { signal, notify: false },
      ),
  });
}

export function useApproveTodo() {
  const client = useQueryClient();
  const [generation, identityId] = keys();
  return useMutation({
    mutationFn: (input: { id: string; version: number; comment?: string }) =>
      apiClient.request(`/api/v1/todos/${input.id}/approve`, todoSchema, {
        method: "POST",
        body: todoApproveSchema.parse({
          version: input.version,
          ...(input.comment ? { comment: input.comment } : {}),
        }),
      }),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: ["mobile", generation, identityId, "todos"],
      }),
  });
}

export function useRejectTodo() {
  const client = useQueryClient();
  const [generation, identityId] = keys();
  return useMutation({
    mutationFn: (input: { id: string; version: number; comment: string }) =>
      apiClient.request(`/api/v1/todos/${input.id}/reject`, todoSchema, {
        method: "POST",
        body: todoRejectSchema.parse({
          version: input.version,
          comment: input.comment,
        }),
      }),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: ["mobile", generation, identityId, "todos"],
      }),
  });
}

/** 学生本人 6 位家长绑定码（7 天有效）。 */
export function useStudentBindCode(enabled = true) {
  const [generation, identityId] = keys();
  return useQuery({
    queryKey: ["mobile", generation, identityId, "bind-code"],
    enabled: enabled && Boolean(identityId),
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/mobile/guardian/bind-code",
        bindCodeResponseSchema,
        { signal, notify: false },
      ),
  });
}

export function useRefreshBindCode() {
  const client = useQueryClient();
  const [generation, identityId] = keys();
  return useMutation({
    mutationFn: () =>
      apiClient.request(
        "/api/v1/mobile/guardian/bind-code/refresh",
        bindCodeResponseSchema,
        { method: "POST" },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: ["mobile", generation, identityId, "bind-code"],
      }),
  });
}

/** 本校公用跳绳设备列表（用于教师「公用跳绳管理」与「我的 → 学校跳绳设备台账」）。 */
export function useSchoolPoolRopes(enabled = true) {
  const [generation, identityId, orgId] = keys();
  return useQuery({
    queryKey: ["mobile", generation, identityId, "school-pool-ropes", orgId],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/devices?ownership=school_pool&page=1&pageSize=100`,
        ropeDeviceListSchema,
        { signal, notify: false },
      ),
  });
}
