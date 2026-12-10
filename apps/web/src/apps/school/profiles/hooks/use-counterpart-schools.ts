import {
  type CounterpartSchoolOptionsQuery,
  counterpartSchoolOptionsQuerySchema,
  counterpartSchoolOptionsSchema,
} from "@smart-sport/contracts";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";

/** 对口候选按档案查询接口取，不走成员可见范围（本校身份看不到别校）。 */
export const counterpartSchoolOptions = (
  identityId: string,
  schoolId: string,
  query: CounterpartSchoolOptionsQuery,
) =>
  queryOptions({
    queryKey: [identityId, "counterpart-schools", schoolId, query],
    retry: false,
    queryFn: ({ signal }) => {
      const input = counterpartSchoolOptionsQuerySchema.parse(query);
      const params = new URLSearchParams(
        Object.entries(input).map(([key, value]) => [key, String(value)]),
      );
      return apiClient.request(
        `/api/v1/schools/${schoolId}/profile/counterpart-options?${params}`,
        counterpartSchoolOptionsSchema,
        { signal, notify: false },
      );
    },
  });

export function useCounterpartSchools(
  identityId: string,
  schoolId: string,
  query: CounterpartSchoolOptionsQuery,
  enabled = true,
) {
  return useQuery({
    ...counterpartSchoolOptions(identityId, schoolId, query),
    enabled,
  });
}
