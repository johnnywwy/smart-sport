import {
  administrativeClassListSchema,
  type ClassCalendarQuery,
  type CreateStudent,
  classCalendarQuerySchema,
  createStudentSchema,
  type DeleteStudent,
  deleteStudentSchema,
  type ExportRequest,
  type GenerateStudentAccountsRequest,
  generateStudentAccountsResultSchema,
  generateStudentAccountsSchema,
  type ResetStudentPasswordRequest,
  type RestoreStudent,
  resetStudentPasswordResultSchema,
  resetStudentPasswordSchema,
  restoreStudentSchema,
  type StudentCheckInput,
  studentCapabilitiesSchema,
  studentCheckInputSchema,
  studentCheckResultSchema,
  studentListQuerySchema,
  studentListSchema,
  studentMutationResultSchema,
  studentSchema,
  studentSensitiveSchema,
  teachingClassListSchema,
  type UpdateStudent,
  updateStudentSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError } from "../../../../shared/api/api-error";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type StudentScope = {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
};

export type StudentFilterOption = { id: string; label: string };

export const initialStudentQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});

const defaults = { staleTime: 30_000, retry: false } as const;
const basePath = (scope: StudentScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/students${id ? `/${id}` : ""}`;

export const studentKey = (scope: StudentScope) =>
  ["school-students", scope.identityId, scope.schoolId, scope.period] as const;

function queryString(
  values: Record<string, string | number | boolean | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export function studentsOptions(scope: StudentScope, query: TableQuery) {
  const input = studentListInput(scope, query);
  return queryOptions({
    ...defaults,
    queryKey: [...studentKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        studentListSchema,
        { signal, notify: false },
      ),
  });
}

/** 导出复用列表筛选，页面只需提供当前查询条件与是否包含明文敏感信息。 */
function studentListInput(scope: StudentScope, query: TableQuery) {
  return studentListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined,
    deleted: query.deleted ? "true" : "false",
    ...(query.filters.status ? { status: query.filters.status } : {}),
    ...(query.filters.classId ? { classId: query.filters.classId } : {}),
    ...(query.filters.teachingClassId
      ? { teachingClassId: query.filters.teachingClassId }
      : {}),
  });
}

export function studentExportRequest(
  scope: StudentScope,
  query: TableQuery,
  includeSensitive: boolean,
): ExportRequest {
  return {
    feature: "student",
    includeSensitive,
    query: studentListInput(scope, query),
  };
}

export function studentCapabilitiesOptions(scope: StudentScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    queryKey: [...studentKey(scope), "options", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}/options?${queryString(input)}`,
        studentCapabilitiesSchema,
        { signal, notify: false },
      ),
  });
}

export function studentClassOptions(scope: StudentScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    queryKey: [...studentKey(scope), "class-options", input],
    queryFn: async ({ signal }): Promise<StudentFilterOption[]> => {
      try {
        const data = await apiClient.request(
          `/api/v1/schools/${scope.schoolId}/classes?${queryString({
            ...input,
            page: 1,
            pageSize: 100,
          })}`,
          administrativeClassListSchema,
          { signal, notify: false },
        );
        return data.items.map((item) => ({
          id: item.id,
          label: item.displayName,
        }));
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return [];
        throw error;
      }
    },
  });
}

export function studentTeachingClassOptions(scope: StudentScope) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    queryKey: [...studentKey(scope), "teaching-class-options", input],
    queryFn: async ({ signal }): Promise<StudentFilterOption[]> => {
      try {
        const data = await apiClient.request(
          `/api/v1/schools/${scope.schoolId}/teaching-classes?${queryString({
            ...input,
            page: 1,
            pageSize: 100,
          })}`,
          teachingClassListSchema,
          { signal, notify: false },
        );
        return data.items.map((item) => ({
          id: item.id,
          label: item.name,
        }));
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return [];
        throw error;
      }
    },
  });
}

export function studentOptions(
  scope: StudentScope,
  id: string,
  enabled = true,
) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...studentKey(scope), "detail", id],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope, id)}?${queryString(input)}`,
        studentSchema,
        { signal, notify: false },
      ),
  });
}

export function checkStudentId(
  scope: StudentScope,
  input: StudentCheckInput,
  signal?: AbortSignal,
) {
  return apiClient.request(
    `${basePath(scope)}/check`,
    studentCheckResultSchema,
    {
      method: "POST",
      body: studentCheckInputSchema.parse(input),
      ...(signal ? { signal } : {}),
      notify: false,
    },
  );
}

export function revealStudentSensitive(
  scope: StudentScope,
  id: string,
  signal?: AbortSignal,
) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}/sensitive?${queryString(input)}`,
    studentSensitiveSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function createStudent(
  scope: StudentScope,
  input: CreateStudent,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope)}?${queryString(calendar)}`,
    studentMutationResultSchema,
    {
      method: "POST",
      body: createStudentSchema.parse(input),
      ...context,
    },
  );
}

export function updateStudent(
  scope: StudentScope,
  id: string,
  input: UpdateStudent,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}?${queryString(calendar)}`,
    studentMutationResultSchema,
    {
      method: "PATCH",
      body: updateStudentSchema.parse(input),
      ...context,
    },
  );
}

export function deleteStudent(
  scope: StudentScope,
  id: string,
  input: DeleteStudent,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}?${queryString(calendar)}`,
    studentMutationResultSchema,
    {
      method: "DELETE",
      body: deleteStudentSchema.parse(input),
      signal: context.signal,
    },
  );
}

export function restoreStudent(
  scope: StudentScope,
  id: string,
  input: RestoreStudent,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}/restore?${queryString(calendar)}`,
    studentMutationResultSchema,
    {
      method: "POST",
      body: restoreStudentSchema.parse(input),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}

export function generateStudentAccounts(
  scope: StudentScope,
  input: GenerateStudentAccountsRequest,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope)}/accounts/generate?${queryString(calendar)}`,
    generateStudentAccountsResultSchema,
    {
      method: "POST",
      body: generateStudentAccountsSchema.parse(input),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}

export function resetStudentPassword(
  scope: StudentScope,
  id: string,
  input: ResetStudentPasswordRequest,
  context: FormSubmissionContext,
) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return apiClient.request(
    `${basePath(scope, id)}/reset-password?${queryString(calendar)}`,
    resetStudentPasswordResultSchema,
    {
      method: "POST",
      body: resetStudentPasswordSchema.parse(input),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}

export async function refreshStudents(
  client: QueryClient,
  scope: StudentScope,
) {
  await client.invalidateQueries({
    queryKey: studentKey(scope),
    refetchType: "none",
  });
  await Promise.all([
    client.invalidateQueries({ queryKey: [...studentKey(scope), "list"] }),
    client.invalidateQueries({ queryKey: [...studentKey(scope), "options"] }),
  ]);
}
