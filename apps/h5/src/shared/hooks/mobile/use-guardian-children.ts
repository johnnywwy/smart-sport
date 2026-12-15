import {
  emptyResultSchema,
  type GuardianRelation,
  guardianChildrenResponseSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function childrenKey() {
  const state = useSession.getState();
  return [
    "mobile",
    state.generation,
    state.currentIdentity?.id,
    "guardian-children",
  ] as const;
}

/** 家长名下的孩子列表（按学生索引现算，转学自动跟随新校）。 */
export function useGuardianChildren() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const identityType = useSession((s) => s.currentIdentity?.type);
  return useQuery({
    queryKey: ["mobile", generation, identityId, "guardian-children"],
    enabled: Boolean(identityId && identityType === "parent"),
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/mobile/guardian/children",
        guardianChildrenResponseSchema,
        {
          signal,
        },
      ),
  });
}

export function useBindChild() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      schoolId: string;
      studentNo: string;
      studentName: string;
      code: string;
      relation: GuardianRelation;
    }) =>
      apiClient.request(
        "/api/v1/mobile/guardian/bind",
        guardianChildrenResponseSchema,
        {
          method: "POST",
          body: input,
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: childrenKey() });
    },
  });
}

export function useUnbindChild() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (studentIndexId: string) =>
      apiClient.request("/api/v1/mobile/guardian/unbind", emptyResultSchema, {
        method: "DELETE",
        body: { studentIndexId },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: childrenKey() });
    },
  });
}
