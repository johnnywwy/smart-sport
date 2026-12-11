import {
  type CreateSportTask,
  createSportTaskResultSchema,
  createSportTaskSchema,
  deleteSportTaskSchema,
  sportItemsSchema,
  sportTaskClassOptionsSchema,
  sportTaskDetailSchema,
  sportTaskListQuerySchema,
  sportTaskListSchema,
  type UpdateSportTask,
  updateSportTaskResultSchema,
  updateSportTaskSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type SportScope = {
  identityId: string;
  schoolId: string;
  period: { academicYearId: string; semesterId: string };
};

export const sportKey = (scope: SportScope) =>
  [scope.identityId, "sports", scope.schoolId, scope.period] as const;

const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const basePath = (scope: SportScope, id?: string) =>
  `/api/v1/schools/${scope.schoolId}/sports/tasks${id ? `/${id}` : ""}`;
const queryString = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );

export function initialSportQuery(): TableQuery {
  return { page: 1, pageSize: 20, keyword: "", filters: {}, deleted: false };
}

export function sportItemsOptions(scope: SportScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...sportKey(scope), "items"],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/sports/items`,
        sportItemsSchema,
        { signal, notify: false },
      ),
  });
}

export function sportClassOptions(scope: SportScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...sportKey(scope), "class-options"],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/sports/class-options?${queryString(scope.period)}`,
        sportTaskClassOptionsSchema,
        { signal, notify: false },
      ),
  });
}

export function sportTasksOptions(scope: SportScope, query: TableQuery) {
  const input = sportTaskListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword || undefined,
    ...(query.filters.status !== undefined && query.filters.status !== ""
      ? { status: query.filters.status }
      : {}),
  });
  return queryOptions({
    ...defaults,
    queryKey: [...sportKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}?${queryString(input)}`,
        sportTaskListSchema,
        { signal, notify: false },
      ),
  });
}

export function sportTaskOptions(
  scope: SportScope,
  id: string,
  enabled = true,
) {
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...sportKey(scope), "detail", id],
    queryFn: ({ signal }) =>
      apiClient.request(basePath(scope, id), sportTaskDetailSchema, {
        signal,
        notify: false,
      }),
  });
}

export function createSportTask(
  scope: SportScope,
  input: CreateSportTask,
  context: FormSubmissionContext,
) {
  return apiClient.request(basePath(scope), createSportTaskResultSchema, {
    method: "POST",
    body: createSportTaskSchema.parse(input),
    ...context,
  });
}

export function updateSportTask(
  scope: SportScope,
  id: string,
  input: UpdateSportTask,
  context: FormSubmissionContext,
) {
  return apiClient.request(basePath(scope, id), updateSportTaskResultSchema, {
    method: "PATCH",
    body: updateSportTaskSchema.parse(input),
    ...context,
  });
}

export function deleteSportTask(
  scope: SportScope,
  id: string,
  version: number,
  context: FormSubmissionContext,
) {
  return apiClient.request(basePath(scope, id), updateSportTaskResultSchema, {
    method: "DELETE",
    body: deleteSportTaskSchema.parse({ version }),
    ...context,
  });
}

export async function refreshSports(client: QueryClient, scope: SportScope) {
  await client.invalidateQueries({ queryKey: sportKey(scope) });
}
