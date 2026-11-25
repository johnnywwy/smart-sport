import {
  assignmentListQuerySchema,
  assignmentListSchema,
  type ClassCalendarQuery,
  type CreateTeacher,
  createTeacherSchema,
  teacherListQuerySchema,
  teacherListSchema,
  teacherMutationResultSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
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
    Object.entries(input).map(([key, value]) => [key, String(value)]),
  );
export const teachersOptions = (scope: TeacherScope, query: TableQuery) => {
  const input = teacherListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword || undefined,
  });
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
