import {
  administrativeClassListSchema,
  assignmentListQuerySchema,
  assignmentListSchema,
  type BatchSetAssignments,
  batchSetAssignmentsResultSchema,
  batchSetAssignmentsSchema,
  type ClassCalendarQuery,
  type CopyAssignmentsFromLastYear,
  type CreateTeacher,
  classListQuerySchema,
  copyAssignmentsFromLastYearSchema,
  copyAssignmentsResultSchema,
  createTeacherSchema,
  type DeleteTeacher,
  deleteTeacherSchema,
  type ExportRequest,
  type RestoreTeacher,
  restoreTeacherSchema,
  teacherListQuerySchema,
  teacherListSchema,
  teacherMutationResultSchema,
  teachingClassListQuerySchema,
  teachingClassListSchema,
  type UpdateTeacher,
  updateTeacherSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { ApiError } from "../../../../shared/api/api-error";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type TeacherScope = {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
};
export const teacherKey = (scope: TeacherScope) =>
  [scope.identityId, "teachers", scope.schoolId, scope.period] as const;
const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const params = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
export const teachersOptions = (scope: TeacherScope, query: TableQuery) => {
  const input = teacherListInput(scope, query);
  return queryOptions({
    ...defaults,
    queryKey: [...teacherKey(scope), "list", "teachers", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/teachers?${params(input)}`,
        teacherListSchema,
        { signal, notify: false },
      ),
  });
};

function teacherListInput(scope: TeacherScope, query: TableQuery) {
  return teacherListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword || undefined,
    deleted: query.deleted ? "true" : "false",
  });
}

/** 导出复用教师列表筛选，页面只需提供当前查询条件与是否包含明文手机号。 */
export function teacherExportRequest(
  scope: TeacherScope,
  query: TableQuery,
  includeSensitive: boolean,
): ExportRequest {
  return {
    feature: "teacher",
    includeSensitive,
    query: teacherListInput(scope, query),
  };
}
export const assignmentsOptions = (scope: TeacherScope, query: TableQuery) => {
  const input = assignmentListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.filters.classKind ? { classKind: query.filters.classKind } : {}),
  });
  return queryOptions({
    ...defaults,
    queryKey: [...teacherKey(scope), "list", "assignments", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/assignments?${params(input)}`,
        assignmentListSchema,
        { signal, notify: false },
      ),
  });
};
export function initialTeacherQuery(): TableQuery {
  return { page: 1, pageSize: 20, keyword: "", filters: {}, deleted: false };
}
export function createTeacher(
  scope: TeacherScope,
  input: CreateTeacher,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/teachers`,
    teacherMutationResultSchema,
    { method: "POST", body: createTeacherSchema.parse(input), ...context },
  );
}
export function updateTeacher(
  scope: TeacherScope,
  id: string,
  input: UpdateTeacher,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/teachers/${id}?${params(scope.period)}`,
    teacherMutationResultSchema,
    { method: "PATCH", body: updateTeacherSchema.parse(input), ...context },
  );
}
export function deleteTeacher(
  scope: TeacherScope,
  id: string,
  input: DeleteTeacher,
  signal?: AbortSignal,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/teachers/${id}?${params(scope.period)}`,
    teacherMutationResultSchema,
    {
      method: "DELETE",
      body: deleteTeacherSchema.parse(input),
      ...(signal ? { signal } : {}),
    },
  );
}
export function restoreTeacher(
  scope: TeacherScope,
  id: string,
  input: RestoreTeacher,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/teachers/${id}/restore?${params(scope.period)}`,
    teacherMutationResultSchema,
    {
      method: "POST",
      body: restoreTeacherSchema.parse(input),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}
export async function assignmentEditorOptions(
  scope: TeacherScope,
  teacherId: string,
  signal?: AbortSignal,
) {
  const assignmentInput = assignmentListQuerySchema.parse({
    ...scope.period,
    teacherId,
    page: 1,
    pageSize: 100,
  });
  const classInput = classListQuerySchema.parse({
    ...scope.period,
    page: 1,
    pageSize: 100,
  });
  const teachingClassInput = teachingClassListQuerySchema.parse({
    ...scope.period,
    page: 1,
    pageSize: 100,
  });
  const requestOptions = {
    ...(signal ? { signal } : {}),
    notify: false as const,
  };
  const [assignments, classes, teachingClasses] = await Promise.all([
    apiClient.request(
      `/api/v1/schools/${scope.schoolId}/assignments?${params(assignmentInput)}`,
      assignmentListSchema,
      requestOptions,
    ),
    apiClient.request(
      `/api/v1/schools/${scope.schoolId}/classes?${params(classInput)}`,
      administrativeClassListSchema,
      requestOptions,
    ),
    apiClient
      .request(
        `/api/v1/schools/${scope.schoolId}/teaching-classes?${params(teachingClassInput)}`,
        teachingClassListSchema,
        requestOptions,
      )
      .then((result) => result.items)
      .catch((caught) => {
        if (caught instanceof ApiError && caught.status === 403) return [];
        throw caught;
      }),
  ]);
  return {
    assignments: assignments.items,
    classes: classes.items,
    teachingClasses,
  };
}
export function batchSetAssignments(
  scope: TeacherScope,
  input: BatchSetAssignments,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/assignments?${params(scope.period)}`,
    batchSetAssignmentsResultSchema,
    { method: "PUT", body: batchSetAssignmentsSchema.parse(input), ...context },
  );
}
export function copyAssignmentsFromLastYear(
  scope: TeacherScope,
  input: CopyAssignmentsFromLastYear,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `/api/v1/schools/${scope.schoolId}/assignments/copy-from-last-year?${params(scope.period)}`,
    copyAssignmentsResultSchema,
    {
      method: "POST",
      body: copyAssignmentsFromLastYearSchema.parse(input),
      ...context,
    },
  );
}
