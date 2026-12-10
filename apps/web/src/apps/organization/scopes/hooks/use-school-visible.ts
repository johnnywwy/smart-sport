import {
  type SchoolIdentityVisible,
  schoolIdentityVisibleSchema,
} from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";

/** 校内成员实际可见：目标须在当前组织内且为本校成员（后端校验）。 */
export function useSchoolVisible(
  identityId: string,
  targetId: string,
  permission: string,
  enabled: boolean,
) {
  return useQuery<SchoolIdentityVisible>({
    queryKey: [identityId, "school-visible", targetId, permission],
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/identities/${targetId}/school-visible?permission=${encodeURIComponent(permission)}`,
        schoolIdentityVisibleSchema,
        { signal, notify: false },
      ),
  });
}
