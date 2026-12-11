import {
  type CreateScoreRecord,
  type CreateScoreStandard,
  createScoreRecordSchema,
  createScoreStandardSchema,
  type ExportRequest,
  type PublishScoreRecord,
  publishScoreRecordSchema,
  scoreItemsSchema,
  scoreMutationResultSchema,
  scoreRecordListQuerySchema,
  scoreRecordListSchema,
  scoreStandardSchema,
  scoreStandardsSchema,
  studentListQuerySchema,
  studentListSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";

export type ScoreScope = {
  identityId: string;
  schoolId: string;
  period: { academicYearId: string; semesterId: string };
};

export const scoreKey = (scope: ScoreScope) =>
  [scope.identityId, "scores", scope.schoolId, scope.period] as const;

const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const basePath = (scope: ScoreScope) =>
  `/api/v1/schools/${scope.schoolId}/scores`;

const queryString = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();

export function initialScoreQuery(): TableQuery {
  return { page: 1, pageSize: 20, keyword: "", filters: {}, deleted: false };
}

export function scoreItemsOptions(scope: ScoreScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...scoreKey(scope), "items"],
    queryFn: ({ signal }) =>
      apiClient.request(`${basePath(scope)}/items`, scoreItemsSchema, {
        signal,
        notify: false,
      }),
  });
}

export function scoreStandardsOptions(scope: ScoreScope) {
  return queryOptions({
    ...defaults,
    queryKey: [...scoreKey(scope), "standards"],
    queryFn: ({ signal }) =>
      apiClient.request(`${basePath(scope)}/standards`, scoreStandardsSchema, {
        signal,
        notify: false,
      }),
  });
}

function scoreRecordListInput(scope: ScoreScope, query: TableQuery) {
  return scoreRecordListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined,
    ...(query.filters.sportItemCode
      ? { sportItemCode: query.filters.sportItemCode }
      : {}),
    ...(query.filters.published && query.filters.published !== "all"
      ? { published: query.filters.published }
      : {}),
  });
}

/** 导出复用成绩列表当前筛选（学年学期、关键字、发布状态、项目），口径与列表一致。 */
export function scoreExportRequest(
  scope: ScoreScope,
  query: TableQuery,
): ExportRequest {
  return {
    feature: "score",
    query: scoreRecordListInput(scope, query),
  };
}

export function scoreRecordsOptions(scope: ScoreScope, query: TableQuery) {
  const input = scoreRecordListInput(scope, query);
  return queryOptions({
    ...defaults,
    queryKey: [...scoreKey(scope), "records", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${basePath(scope)}/records?${queryString(input)}`,
        scoreRecordListSchema,
        { signal, notify: false },
      ),
  });
}

/** 录入时选学生：复用学生列表接口（后端按任教范围收窄），只取首屏选项。 */
export function scoreStudentOptions(scope: ScoreScope, keyword: string) {
  const input = studentListQuerySchema.parse({
    ...scope.period,
    page: 1,
    pageSize: 20,
    keyword: keyword.trim() || undefined,
  });
  return queryOptions({
    ...defaults,
    queryKey: [...scoreKey(scope), "student-options", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/students?${queryString(input)}`,
        studentListSchema,
        { signal, notify: false },
      ),
  });
}

export function createScoreRecord(
  scope: ScoreScope,
  input: CreateScoreRecord,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope)}/records`,
    scoreMutationResultSchema,
    {
      method: "POST",
      body: createScoreRecordSchema.parse(input),
      ...context,
    },
  );
}

export function updateScoreRecord(
  scope: ScoreScope,
  id: string,
  input: { version: number; rawValue?: number },
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope)}/records/${id}`,
    scoreMutationResultSchema,
    {
      method: "PATCH",
      body: { version: input.version, rawValue: input.rawValue },
      ...context,
    },
  );
}

export function publishScoreRecord(
  scope: ScoreScope,
  id: string,
  input: PublishScoreRecord,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope)}/records/${id}/publish`,
    scoreMutationResultSchema,
    {
      method: "POST",
      body: publishScoreRecordSchema.parse(input),
      ...context,
    },
  );
}

export function createScoreStandard(
  scope: ScoreScope,
  input: CreateScoreStandard,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${basePath(scope)}/standards`,
    scoreStandardSchema,
    {
      method: "POST",
      body: createScoreStandardSchema.parse(input),
      ...context,
    },
  );
}

export async function refreshScores(client: QueryClient, scope: ScoreScope) {
  await client.invalidateQueries({ queryKey: scoreKey(scope) });
}
