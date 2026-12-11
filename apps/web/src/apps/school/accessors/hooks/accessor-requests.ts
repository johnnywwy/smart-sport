import {
  schoolAccessorListSchema,
  schoolAccessorsQuerySchema,
  schoolAccessRecordListSchema,
  schoolAccessRecordsQuerySchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";

export type AccessorScope = {
  identityId: string;
  schoolId: string;
};

export const initialAccessorQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});

const defaults = { staleTime: 15_000, retry: false } as const;

export const accessorKey = (scope: AccessorScope) =>
  ["school-accessors", scope.identityId, scope.schoolId] as const;

function pageInput(query: TableQuery) {
  return { page: query.page, pageSize: query.pageSize };
}

export function accessorListOptions(scope: AccessorScope, query: TableQuery) {
  const input = schoolAccessorsQuerySchema.parse(pageInput(query));
  return queryOptions({
    ...defaults,
    queryKey: [...accessorKey(scope), "list", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/accessors?page=${input.page}&pageSize=${input.pageSize}`,
        schoolAccessorListSchema,
        { signal, notify: false },
      ),
  });
}

export function accessRecordListOptions(
  scope: AccessorScope,
  query: TableQuery,
) {
  const input = schoolAccessRecordsQuerySchema.parse(pageInput(query));
  return queryOptions({
    ...defaults,
    queryKey: [...accessorKey(scope), "records", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/accessors/records?page=${input.page}&pageSize=${input.pageSize}`,
        schoolAccessRecordListSchema,
        { signal, notify: false },
      ),
  });
}
