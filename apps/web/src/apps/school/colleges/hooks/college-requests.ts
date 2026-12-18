import {
  type CreateCollege,
  type CreateMajor,
  collegeCapabilitiesQuerySchema,
  collegeCapabilitiesSchema,
  collegeListQuerySchema,
  collegeListSchema,
  collegeMutationResultSchema,
  collegeSchema,
  createCollegeSchema,
  createMajorSchema,
  deleteCollegeResourceSchema,
  majorListQuerySchema,
  majorListSchema,
  majorSchema,
  restoreCollegeResourceSchema,
  type UpdateCollege,
  type UpdateMajor,
  updateCollegeSchema,
  updateMajorSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
export type CollegeScope = { identityId: string; schoolId: string };
export const collegeKey = (s: CollegeScope) =>
  [s.identityId, "colleges", s.schoolId] as const;
const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const path = (s: CollegeScope, kind: "colleges" | "majors", id?: string) =>
  `/api/v1/schools/${s.schoolId}/${kind}${id ? `/${id}` : ""}`;
const queryString = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
export function collegesOptions(s: CollegeScope, query: TableQuery) {
  const input = collegeListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword,
    deleted: query.deleted ? "true" : "false",
  });
  return queryOptions({
    ...defaults,
    queryKey: [...collegeKey(s), "list", "colleges", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${path(s, "colleges")}?${queryString(input)}`,
        collegeListSchema,
        { signal, notify: false },
      ),
  });
}
export function majorsOptions(
  s: CollegeScope,
  collegeId: string,
  query: TableQuery,
) {
  const input = majorListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword,
    collegeId,
    deleted: query.deleted ? "true" : "false",
  });
  return queryOptions({
    ...defaults,
    queryKey: [...collegeKey(s), "list", "majors", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${path(s, "majors")}?${queryString(input)}`,
        majorListSchema,
        { signal, notify: false },
      ),
  });
}
export const collegeOptions = (s: CollegeScope, id: string, enabled = true) =>
  queryOptions({
    ...defaults,
    enabled,
    queryKey: [...collegeKey(s), "detail", "colleges", id],
    queryFn: ({ signal }) =>
      apiClient.request(path(s, "colleges", id), collegeSchema, {
        signal,
        notify: false,
      }),
  });
export const majorOptions = (s: CollegeScope, id: string, enabled = true) =>
  queryOptions({
    ...defaults,
    enabled,
    queryKey: [...collegeKey(s), "detail", "majors", id],
    queryFn: ({ signal }) =>
      apiClient.request(path(s, "majors", id), majorSchema, {
        signal,
        notify: false,
      }),
  });
export function collegeCapabilitiesOptions(
  s: CollegeScope,
  collegeId?: string,
) {
  const input = collegeCapabilitiesQuerySchema.parse(
    collegeId ? { collegeId } : {},
  );
  return queryOptions({
    ...defaults,
    queryKey: [...collegeKey(s), "options", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${path(s, "colleges")}/options?${queryString(input)}`,
        collegeCapabilitiesSchema,
        { signal, notify: false },
      ),
  });
}
export const createCollege = (
  s: CollegeScope,
  input: CreateCollege,
  context: FormSubmissionContext,
) =>
  apiClient.request(path(s, "colleges"), collegeMutationResultSchema, {
    method: "POST",
    body: createCollegeSchema.parse(input),
    ...context,
  });
export const createMajor = (
  s: CollegeScope,
  input: CreateMajor,
  context: FormSubmissionContext,
) =>
  apiClient.request(path(s, "majors"), collegeMutationResultSchema, {
    method: "POST",
    body: createMajorSchema.parse(input),
    ...context,
  });
export const updateCollege = (
  s: CollegeScope,
  id: string,
  input: UpdateCollege,
  context: FormSubmissionContext,
) =>
  apiClient.request(path(s, "colleges", id), collegeMutationResultSchema, {
    method: "PATCH",
    body: updateCollegeSchema.parse(input),
    ...context,
  });
export const updateMajor = (
  s: CollegeScope,
  id: string,
  input: UpdateMajor,
  context: FormSubmissionContext,
) =>
  apiClient.request(path(s, "majors", id), collegeMutationResultSchema, {
    method: "PATCH",
    body: updateMajorSchema.parse(input),
    ...context,
  });
export const deleteCollegeResource = (
  s: CollegeScope,
  kind: "college" | "major",
  id: string,
  version: number,
  context: FormSubmissionContext,
) =>
  apiClient.request(
    path(s, kind === "college" ? "colleges" : "majors", id),
    collegeMutationResultSchema,
    {
      method: "DELETE",
      body: deleteCollegeResourceSchema.parse({ version }),
      signal: context.signal,
    },
  );
export const restoreCollegeResource = (
  s: CollegeScope,
  kind: "college" | "major",
  id: string,
  version: number,
  context: FormSubmissionContext,
) =>
  apiClient.request(
    `${path(s, kind === "college" ? "colleges" : "majors", id)}/restore`,
    collegeMutationResultSchema,
    {
      method: "POST",
      body: restoreCollegeResourceSchema.parse({ version }),
      signal: context.signal,
    },
  );
/** 删除后的旧详情只标记过期；列表和能力立即刷新，弹窗成功关闭前不触发404。 */
export async function refreshColleges(
  client: QueryClient,
  scope: CollegeScope,
) {
  await client.invalidateQueries({
    queryKey: collegeKey(scope),
    refetchType: "none",
  });
  await Promise.all([
    client.invalidateQueries({ queryKey: [...collegeKey(scope), "list"] }),
    client.invalidateQueries({ queryKey: [...collegeKey(scope), "options"] }),
  ]);
}
