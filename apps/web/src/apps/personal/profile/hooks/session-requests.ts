import { emptyResultSchema, userSessionsSchema } from "@smart-sport/contracts";
import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";

export const sessionQueryKey = (identityId: string) =>
  [identityId, "personal-sessions"] as const;

export function fetchMySessions() {
  return apiClient.request("/api/v1/auth/sessions", userSessionsSchema);
}

export async function revokeMySession(sessionId: string) {
  await apiClient.request(
    `/api/v1/auth/sessions/${sessionId}`,
    emptyResultSchema,
    { method: "DELETE", notify: false },
  );
}

export function invalidateMySessions(
  queryClient: QueryClient,
  identityId: string,
) {
  return queryClient.invalidateQueries({
    queryKey: sessionQueryKey(identityId),
  });
}
