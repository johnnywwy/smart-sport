import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type AccessorScope,
  accessorListOptions,
  accessRecordListOptions,
} from "./accessor-requests";

export function useAccessors(
  scope: AccessorScope,
  peopleQuery: TableQuery,
  recordsQuery: TableQuery = peopleQuery,
) {
  return {
    people: useQuery(accessorListOptions(scope, peopleQuery)),
    records: useQuery(accessRecordListOptions(scope, recordsQuery)),
  };
}
