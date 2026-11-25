import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type TeachingClassScope,
  teachingClassCapabilitiesOptions,
  teachingClassesOptions,
} from "./teaching-class-requests";

export function useTeachingClasses(
  scope: TeachingClassScope,
  query: TableQuery,
) {
  return {
    list: useQuery(teachingClassesOptions(scope, query)),
    capabilities: useQuery(teachingClassCapabilitiesOptions(scope)),
  };
}
