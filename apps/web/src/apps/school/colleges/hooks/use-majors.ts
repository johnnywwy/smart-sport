import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type CollegeScope,
  collegeCapabilitiesOptions,
  collegeOptions,
  majorsOptions,
} from "./college-requests";
export function useMajors(
  scope: CollegeScope,
  collegeId: string,
  query: TableQuery,
) {
  return {
    items: useQuery(majorsOptions(scope, collegeId, query)),
    college: useQuery(collegeOptions(scope, collegeId)),
    capabilities: useQuery(collegeCapabilitiesOptions(scope, collegeId)),
  };
}
