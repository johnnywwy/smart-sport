import {
  type ClassCalendarQuery,
  type CreateTeachingClass,
  classCalendarQuerySchema,
  createTeachingClassSchema,
  type DeleteTeachingClass,
  deleteTeachingClassSchema,
  type ExportRequest,
  type RestoreTeachingClass,
  restoreTeachingClassSchema,
  type SetTeachingClassStudents,
  setTeachingClassStudentsResultSchema,
  setTeachingClassStudentsSchema,
  teachingClassCapabilitiesSchema,
  teachingClassListQuerySchema,
  teachingClassListSchema,
  teachingClassMutationResultSchema,
  teachingClassSchema,
  teachingClassStudentCandidateListSchema,
  teachingClassStudentCandidateQuerySchema,
  teachingClassStudentListSchema,
  type UpdateTeachingClass,
  updateTeachingClassSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type TeachingClassScope = {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
};

export const teachingClassKey = (scope: TeachingClassScope) =>
  [scope.identityId, "teaching-classes", scope.schoolId, scope.period] as const;

const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const basePath = (scope: TeachingClassScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/teaching-classes${id ? `/${id}` : ""}`;
const queryString = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );

export function initialTeachingClassQuery(): TableQuery {
  return { page: 1, pageSize: 20, keyword: "", filters: {}, deleted: false };
}

export function teachingClassesOptions(
  scope: TeachingClassScope,
  query: TableQuery,
) {
  const input = teachingClassListInput(scope, query);
  return queryOptions({
    ...defaults,
    queryKey: [...teachingClassKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        teachingClassListSchema,
        { signal, notify: false },
      ),
  });
}

function teachingClassListInput(scope: TeachingClassScope, query: TableQuery) {
  return teachingClassListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword || undefined,
    deleted: query.deleted ? "true" : "false",
    ...(query.filters.status !== undefined && query.filters.status !== ""
      ? { status: query.filters.status }
      : {}),
  });
}

/** 导出复用教学班列表筛选，教学班不含敏感字段。 */
export function teachingClassExportRequest(
  scope: TeachingClassScope,
  query: TableQuery,
): ExportRequest {
  return {
    feature: "teaching-class",
    query: teachingClassListInput(scope, query),
  };
}

export function teachingClassCapabilitiesOptions(scope: TeachingClassScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    queryKey: [...teachingClassKey(scope), "options", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}/options?${queryString(input)}`,
        teachingClassCapabilitiesSchema,
        { signal, notify: false },
      ),
  });
}

export function teachingClassOptions(
  scope: TeachingClassScope,
  id: string,
  enabled = true,
) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...teachingClassKey(scope), "detail", id],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope, id)}?${queryString(input)}`,
        teachingClassSchema,
        { signal, notify: false },
      ),
  });
}

export async function loadTeachingClassRoster(
  scope: TeachingClassScope,
  id: string,
  signal?: AbortSignal,
) {
  const input = classCalendarQuerySchema.parse(scope.period);
  const options = { ...(signal ? { signal } : {}), notify: false as const };
  const [teachingClass, roster] = await Promise.all([
    apiClient.request(
      `${basePath(scope, id)}?${queryString(input)}`,
      teachingClassSchema,
      options,
    ),
    apiClient.request(
      `${basePath(scope, id)}/students?${queryString(input)}`,
      teachingClassStudentListSchema,
      options,
    ),
  ]);
  return { teachingClass, students: roster.items };
}

export function loadTeachingClassStudentCandidates(
  scope: TeachingClassScope,
  query: { page?: number; pageSize?: number; keyword?: string },
  signal?: AbortSignal,
) {
  const input = teachingClassStudentCandidateQuerySchema.parse({
    ...scope.period,
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 50,
    keyword: query.keyword?.trim() || undefined,
  });
  return apiClient.request(
    `${basePath(scope)}/student-candidates?${queryString(input)}`,
    teachingClassStudentCandidateListSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function createTeachingClass(
  scope: TeachingClassScope,
  input: CreateTeachingClass,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope)}?${queryString(calendar)}`,
    teachingClassMutationResultSchema,
    {
      method: "POST",
      body: createTeachingClassSchema.parse(input),
      ...context,
    },
  );
}

export function updateTeachingClass(
  scope: TeachingClassScope,
  id: string,
  input: UpdateTeachingClass,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}?${queryString(calendar)}`,
    teachingClassMutationResultSchema,
    {
      method: "PATCH",
      body: updateTeachingClassSchema.parse(input),
      ...context,
    },
  );
}

export function deleteTeachingClass(
  scope: TeachingClassScope,
  id: string,
  input: DeleteTeachingClass,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}?${queryString(calendar)}`,
    teachingClassMutationResultSchema,
    {
      method: "DELETE",
      body: deleteTeachingClassSchema.parse(input),
      signal: context.signal,
    },
  );
}

export function restoreTeachingClass(
  scope: TeachingClassScope,
  id: string,
  input: RestoreTeachingClass,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}/restore?${queryString(calendar)}`,
    teachingClassMutationResultSchema,
    {
      method: "POST",
      body: restoreTeachingClassSchema.parse(input),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}

export function setTeachingClassStudents(
  scope: TeachingClassScope,
  id: string,
  input: SetTeachingClassStudents,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}/students?${queryString(calendar)}`,
    setTeachingClassStudentsResultSchema,
    {
      method: "PUT",
      body: setTeachingClassStudentsSchema.parse(input),
      ...context,
    },
  );
}

/** 删除后的旧详情只标记过期；列表与能力立即刷新，避免弹窗关闭前触发 404。 */
export async function refreshTeachingClasses(
  client: QueryClient,
  scope: TeachingClassScope,
) {
  await client.invalidateQueries({
    queryKey: teachingClassKey(scope),
    refetchType: "none",
  });
  await Promise.all([
    client.invalidateQueries({
      queryKey: [...teachingClassKey(scope), "list"],
    }),
    client.invalidateQueries({
      queryKey: [...teachingClassKey(scope), "options"],
    }),
  ]);
}
