import { currentAcademicSchema } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

/** 当前学年学期（移动端取日历的统一入口，与后台同一接口）。 */
export function useCurrentCalendar() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  return useQuery({
    queryKey: ["mobile", generation, identityId, "current-calendar"],
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/academic-years/current",
        currentAcademicSchema,
        {
          signal,
        },
      ),
  });
}
