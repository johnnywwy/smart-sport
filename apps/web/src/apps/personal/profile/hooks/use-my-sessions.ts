import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  fetchMySessions,
  revokeMySession,
  sessionQueryKey,
} from "./session-requests";

export function useMySessions(identityId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: sessionQueryKey(identityId),
    queryFn: () => fetchMySessions(),
  });
  const revoke = useMutation({
    mutationFn: (sessionId: string) => revokeMySession(sessionId),
    onSuccess: async () => {
      useApiEvents.getState().notifySuccess("已下线该设备会话", "会话已下线");
      await queryClient.invalidateQueries({
        queryKey: sessionQueryKey(identityId),
      });
    },
    onError: (error) => {
      useApiEvents
        .getState()
        .notifyError(
          error instanceof Error ? error.message : "下线会话失败",
          "下线失败",
        );
    },
  });
  return { query, revoke };
}
