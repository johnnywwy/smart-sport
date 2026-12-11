import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type AccessorScope,
  accessorListOptions,
  accessRecordListOptions,
} from "./accessor-requests";

export function useAccessors(scope: AccessorScope, query: TableQuery) {
  return {
    people: useQuery(accessorListOptions(scope, query)),
    records: useQuery(accessRecordListOptions(scope, query)),
  };
}
