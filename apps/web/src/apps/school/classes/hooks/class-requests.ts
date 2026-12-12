import {
  administrativeClassListSchema,
  administrativeClassSchema,
  type ClassCalendarQuery,
  type CreateClass,
  classCalendarQuerySchema,
  classMutationResultSchema,
  classOptionsQuerySchema,
  classOptionsSchema,
  classWorkspaceListQuerySchema,
  classWorkspaceOptionsSchema,
  createClassSchema,
  deleteClassSchema,
  type ExportRequest,
  restoreClassSchema,
  type UpdateClass,
  updateClassSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type ClassScope = {
  identityId: string;
  schoolId: string;
  period: ClassCalendarQuery;
};
export const classKey = (scope: ClassScope) =>
  [scope.identityId, "classes", scope.schoolId, scope.period] as const;
function path(scope: ClassScope, id?: string) {
  const calendar = classCalendarQuerySchema.parse(scope.period);
  return `/api/v1/schools/${scope.schoolId}/classes${id ? `/${id}` : ""}?${new URLSearchParams(calendar)}`;
}
const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
export const classesOptions = (scope: ClassScope, query: TableQuery) => {
  const input = classListInput(scope, query);
  return queryOptions({
    ...defaults,
    queryKey: [...classKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/classes?${new URLSearchParams(
          Object.entries(input)
            .filter(([, value]) => value !== undefined && value !== "")
            .map(([key, value]) => [key, String(value)]),
        )}`,
        administrativeClassListSchema,
        { signal, notify: false },
      ),
  });
};

function classListInput(scope: ClassScope, query: TableQuery) {
  return classWorkspaceListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword,
    deleted: query.deleted ? "true" : "false",
    ...(query.filters.grade ? { grade: query.filters.grade } : {}),
    ...(query.filters.collegeId ? { collegeId: query.filters.collegeId } : {}),
    ...(query.filters.majorId ? { majorId: query.filters.majorId } : {}),
  });
}

/** 导出复用班级列表筛选，行政班不含敏感字段。 */
export function classExportRequest(
  scope: ClassScope,
  query: TableQuery,
): ExportRequest {
  return { feature: "class", query: classListInput(scope, query) };
}
export const classOptions = (scope: ClassScope, id: string) =>
  queryOptions({
    ...defaults,
    queryKey: [...classKey(scope), "detail", id],
    queryFn: ({ signal }) =>
      apiClient.request(path(scope, id), administrativeClassSchema, {
        signal,
        notify: false,
      }),
  });
export function saveClass(
  scope: ClassScope,
  id: string,
  values: UpdateClass,
  context: FormSubmissionContext,
) {
  return apiClient.request(path(scope, id), classMutationResultSchema, {
    method: "PATCH",
    body: updateClassSchema.parse(values),
    ...context,
  });
}
export function removeClass(
  scope: ClassScope,
  id: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(path(scope, id), classMutationResultSchema, {
    method: "DELETE",
    body: deleteClassSchema.parse({ version }),
    signal: context.signal,
  });
}

export function restoreClass(
  scope: ClassScope,
  id: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${path(scope, id).split("?")[0]}/restore?${new URLSearchParams(classCalendarQuerySchema.parse(scope.period))}`,
    classMutationResultSchema,
    {
      method: "POST",
      body: restoreClassSchema.parse({ version }),
      idempotencyKey: context.idempotencyKey,
      signal: context.signal,
    },
  );
}

/** 标记详情过期但不抢在弹窗关闭前重查已删除目标；列表立即刷新。 */
export async function refreshClasses(client: QueryClient, scope: ClassScope) {
  await client.invalidateQueries({
    queryKey: classKey(scope),
    refetchType: "none",
  });
  await Promise.all([
    client.invalidateQueries({ queryKey: [...classKey(scope), "list"] }),
    client.invalidateQueries({
      queryKey: [...classKey(scope), "workspace-options"],
    }),
  ]);
}

export const classCandidatesOptions = (
  scope: ClassScope,
  action: "view" | "create",
) => {
  const query = classOptionsQuerySchema.parse({ ...scope.period, action });
  return queryOptions({
    ...defaults,
    queryKey: [...classKey(scope), "options", action],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/classes/options?${new URLSearchParams(query)}`,
        classOptionsSchema,
        { signal, notify: false },
      ),
  });
};
export const classWorkspaceCandidatesOptions = (
  scope: ClassScope,
  action: "view" | "create",
) => {
  const query = classOptionsQuerySchema.parse({ ...scope.period, action });
  return queryOptions({
    ...defaults,
    queryKey: [...classKey(scope), "workspace-options", action],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/classes/workspace-options?${new URLSearchParams(query)}`,
        classWorkspaceOptionsSchema,
        { signal, notify: false },
      ),
  });
};
export function createClass(
  scope: ClassScope,
  values: CreateClass,
  context: FormSubmissionContext,
) {
  return apiClient.request(path(scope), classMutationResultSchema, {
    method: "POST",
    body: createClassSchema.parse(values),
    ...context,
  });
}
