import {
  guardianScoreSchema,
  studentScoreSummarySchema,
} from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

/** 学生本人成绩汇总（仅已发布记录；学年 ID 由当前学历决定）。 */
export function useMyScoreSummary(academicYearId: string | undefined) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "my-scores",
      orgId,
      academicYearId,
    ],
    enabled: Boolean(identityId && orgId && academicYearId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/scores/mine?academicYearId=${academicYearId}`,
        studentScoreSummarySchema,
        { signal },
      ),
  });
}

/**
 * 家长看孩子成绩（按绑定关系只读）。
 * schoolId 取孩子当前所在学校（转学自动跟随），studentIndexId 为孩子索引。
 */
export function useGuardianScore(
  schoolId: string | undefined,
  studentIndexId: string | undefined,
  academicYearId: string | undefined,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "guardian-scores",
      schoolId,
      studentIndexId,
      academicYearId,
    ],
    enabled: Boolean(
      identityId && schoolId && studentIndexId && academicYearId,
    ),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/scores/guardian?studentIndexId=${studentIndexId}&academicYearId=${academicYearId}`,
        guardianScoreSchema,
        { signal },
      ),
  });
}
