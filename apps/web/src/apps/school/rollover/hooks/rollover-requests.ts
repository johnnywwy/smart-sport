import {
  type ClassCalendarQuery,
  type RolloverOptions,
  type RolloverRun,
  type RolloverUndo,
  rolloverPreviewInputSchema,
  rolloverPreviewSchema,
  rolloverRunSchema,
  rolloverSchema,
  rolloverUndoSchema,
  rolloverViewSchema,
  studentListQuerySchema,
  studentListSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError } from "../../../../shared/api/api-error";
import { apiClient } from "../../../../shared/api/client";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import type { RolloverScope } from "../rollover-state";

export type RolloverStudentOption = {
  id: string;
  label: string;
  className: string;
};

const defaults = { staleTime: 10_000, retry: false } as const;
const basePath = (scope: RolloverScope) =>
  `/api/v1/schools/${scope.schoolId}/rollover`;

export const rolloverKey = (scope: RolloverScope) =>
  ["school-rollover", scope.identityId, scope.schoolId] as const;

function queryString(
  values: Record<string, string | number | boolean | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export function rolloverViewOptions(scope: RolloverScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...rolloverKey(scope), "view"],
    queryFn: ({ signal }) =>
      apiClient.request(`${basePath(scope)}`, rolloverViewSchema, {
        signal,
        notify: false,
      }),
  });
}

export function rolloverPreviewOptions(
  scope: RolloverScope,
  options: RolloverOptions,
) {
  const input = rolloverPreviewInputSchema.parse({ options });
  return queryOptions({
    ...defaults,
    queryKey: [...rolloverKey(scope), "preview", input],
    queryFn: ({ signal }) =>
      apiClient.request(`${basePath(scope)}/preview`, rolloverPreviewSchema, {
        method: "POST",
        body: input,
        signal,
        notify: false,
      }),
  });
}

/** 添加留级/休学学生时按当前在读学生挑选；缺少权限或跨范围时退回空列表。 */
export function rolloverStudentOptions(
  scope: RolloverScope,
  period: ClassCalendarQuery | null,
) {
  return queryOptions({
    ...defaults,
    staleTime: 60_000,
    enabled: period !== null,
    queryKey: [...rolloverKey(scope), "students", period ?? "none"],
    queryFn: async ({ signal }): Promise<RolloverStudentOption[]> => {
      if (!period) return [];
      // pageSize 上限 100：分页拉齐在读学生（最多 20 页，超出以已取部分为准，不打断选人）。
      const collected: RolloverStudentOption[] = [];
      try {
        for (let page = 1; page <= 20; page += 1) {
          const input = studentListQuerySchema.parse({
            ...period,
            page,
            pageSize: 100,
            status: "studying",
          });
          const data = await apiClient.request(
            `/api/v1/schools/${scope.schoolId}/students?${queryString(input)}`,
            studentListSchema,
            { signal, notify: false },
          );
          collected.push(
            ...data.items.map((item) => ({
              id: item.id,
              label: item.name,
              className: item.className,
            })),
          );
          if (data.items.length < input.pageSize) break;
        }
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return [];
        throw error;
      }
      return collected;
    },
  });
}

export function runRollover(
  scope: RolloverScope,
  input: RolloverRun,
  context: FormSubmissionContext,
) {
  return apiClient.request(`${basePath(scope)}/run`, rolloverSchema, {
    method: "POST",
    body: rolloverRunSchema.parse(input),
    ...context,
  });
}

export function undoRollover(
  scope: RolloverScope,
  input: RolloverUndo,
  context: FormSubmissionContext,
) {
  return apiClient.request(`${basePath(scope)}/undo`, rolloverSchema, {
    method: "POST",
    body: rolloverUndoSchema.parse(input),
    ...context,
  });
}

export async function refreshRollover(
  client: QueryClient,
  scope: RolloverScope,
) {
  await client.invalidateQueries({
    queryKey: rolloverKey(scope),
    refetchType: "none",
  });
  await client.invalidateQueries({ queryKey: [...rolloverKey(scope), "view"] });
}
