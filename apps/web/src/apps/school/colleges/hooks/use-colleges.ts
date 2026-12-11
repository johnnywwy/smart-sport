import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type CollegeScope,
  collegeCapabilitiesOptions,
  collegeKey,
  collegesOptions,
} from "./college-requests";
export function useColleges(scope: CollegeScope, query: TableQuery) {
  const client = useQueryClient();
  return {
    refreshDetails: () =>
      client.invalidateQueries({ queryKey: [...collegeKey(scope), "detail"] }),
    items: useQuery(collegesOptions(scope, query)),
    capabilities: useQuery(collegeCapabilitiesOptions(scope)),
  };
}
