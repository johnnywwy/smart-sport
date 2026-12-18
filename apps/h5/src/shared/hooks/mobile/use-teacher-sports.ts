import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  type CreateSportTask,
  createSportTaskResultSchema,
  createSportTaskSchema,
  guardianTodayQuerySchema,
  guardianTodaySchema,
  sportTaskClassOptionsSchema,
  sportTaskDetailSchema,
  sportTaskListSchema,
  updateSportTaskResultSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";
import { useCurrentCalendar } from "./use-current-calendar";

function schoolId() {
  return useSession.getState().currentIdentity?.orgId ?? "";
}

/** 教师可布置班级：仅本人任教班级，由服务端按任课关系计算。 */
export function useSportClassOptions() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const calendarQuery = useCurrentCalendar();
  const academicYearId = calendarQuery.data?.academicYear?.id;
  const semesterId = calendarQuery.data?.semester?.id;
  const query = useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "sport-class-options",
      orgId,
      academicYearId,
      semesterId,
    ],
    enabled: Boolean(identityId && orgId && academicYearId && semesterId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/class-options?academicYearId=${academicYearId}&semesterId=${semesterId}`,
        sportTaskClassOptionsSchema,
        { signal },
      ),
  });
  return { calendarQuery, query, academicYearId, semesterId };
}

/** 教师已布置的运动任务列表（仅本人发布，服务端按登录身份过滤）。 */
export function useMySportTasks() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const { academicYearId, semesterId } = useSportClassOptionsCalendar();
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "my-sport-tasks",
      orgId,
      academicYearId,
      semesterId,
    ],
    enabled: Boolean(identityId && orgId && academicYearId && semesterId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/tasks?page=1&pageSize=100&academicYearId=${academicYearId}&semesterId=${semesterId}`,
        sportTaskListSchema,
        { signal },
      ),
  });
}

function useSportClassOptionsCalendar() {
  const calendarQuery = useCurrentCalendar();
  return {
    academicYearId: calendarQuery.data?.academicYear?.id,
    semesterId: calendarQuery.data?.semester?.id,
  };
}

/** 单个运动任务详情与学生进度（仅本人布置的任务，服务端 404 兜底）。 */
export function useSportTaskDetail(taskId: string | null) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "sport-task-detail",
      orgId,
      taskId,
    ],
    enabled: Boolean(identityId && orgId && taskId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/tasks/${taskId}`,
        sportTaskDetailSchema,
        { signal },
      ),
  });
}

/** 家长今日情况：按已绑定孩子的学生索引解析，只读不代提交。 */
export function useGuardianToday(
  schoolIdValue: string | null,
  studentIndexId: string | null,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "guardian-today",
      schoolIdValue,
      studentIndexId,
    ],
    enabled: Boolean(identityId && schoolIdValue && studentIndexId),
    queryFn: ({ signal }) => {
      const query = guardianTodayQuerySchema.parse({
        studentIndexId,
      });
      const params = new URLSearchParams({
        studentIndexId: query.studentIndexId,
      });
      return apiClient.request(
        `/api/v1/schools/${schoolIdValue}/sports/guardian/today?${params}`,
        guardianTodaySchema,
        { signal },
      );
    },
  });
}

/** 布置运动任务：提交前用契约校验，幂等键由客户端生成一次。 */
export function useCreateSportTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSportTask) => {
      const body = createSportTaskSchema.parse(input);
      return apiClient.request(
        `/api/v1/schools/${schoolId()}/sports/tasks`,
        createSportTaskResultSchema,
        { method: "POST", body, idempotencyKey: createIdempotencyKey() },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mobile"] });
    },
  });
}

/** 删除运动任务：携带乐观锁版本，成功后刷新列表与详情。 */
export function useDeleteSportTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; version: number }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/sports/tasks/${input.id}`,
        updateSportTaskResultSchema,
        {
          method: "DELETE",
          body: { version: input.version },
          idempotencyKey: createIdempotencyKey(),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mobile"] });
    },
  });
}
