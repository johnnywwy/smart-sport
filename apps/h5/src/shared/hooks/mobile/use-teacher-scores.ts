import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  type CreateScoreRecord,
  createScoreRecordSchema,
  scoreItemsSchema,
  scoreMutationResultSchema,
  scoreRecordListSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";
import { useCurrentCalendar } from "./use-current-calendar";

function schoolId() {
  return useSession.getState().currentIdentity?.orgId ?? "";
}

/** 本校已启用体测项目：与后台成绩项目同一接口，录入页只展示服务端返回项。 */
export function useScoreItems() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, identityId, "score-items", orgId],
    enabled: Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/scores/items`,
        scoreItemsSchema,
        { signal },
      ),
  });
}

/**
 * 教师录入成绩：移动端会话带 mobile 声明，服务端仍按任教关系收窄；
 * 非任教学生后端返回 20603，前端只显示后端中文提示，不在本地放行。
 */
export function useCreateScoreRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateScoreRecord) => {
      const body = createScoreRecordSchema.parse(input);
      return apiClient.request(
        `/api/v1/schools/${schoolId()}/scores/records`,
        scoreMutationResultSchema,
        { method: "POST", body, idempotencyKey: createIdempotencyKey() },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mobile"] });
    },
  });
}

/**
 * 当前班本学期成绩列表（只读回看）：按班级与学年筛选，
 * 范围由服务端按任教关系收窄，前端不传教师 id 伪造。
 */
export function useTeacherClassScores(
  classKind: "admin" | "teaching",
  classId: string | null,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const calendarQuery = useCurrentCalendar();
  const academicYearId = calendarQuery.data?.academicYear?.id;
  const semesterId = calendarQuery.data?.semester?.id;
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-class-scores",
      orgId,
      classKind,
      classId,
      academicYearId,
      semesterId,
    ],
    enabled: Boolean(identityId && orgId && classId && academicYearId),
    queryFn: ({ signal }) => {
      if (!academicYearId || !classId || !orgId) {
        throw new Error("missing academicYearId, classId or schoolId");
      }
      const params = new URLSearchParams({
        page: "1",
        pageSize: "100",
        academicYearId,
        classKind,
        classId,
      });
      if (semesterId) params.set("semesterId", semesterId);
      return apiClient.request(
        `/api/v1/schools/${orgId}/scores/records?${params}`,
        scoreRecordListSchema,
        { signal },
      );
    },
  });
}
