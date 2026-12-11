import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type SportScope,
  sportClassOptions,
  sportItemsOptions,
  sportTaskOptions,
  sportTasksOptions,
} from "./sport-requests";

export function useSports(scope: SportScope, query: TableQuery) {
  return {
    list: useQuery(sportTasksOptions(scope, query)),
    items: useQuery(sportItemsOptions(scope)),
    classOptions: useQuery(sportClassOptions(scope)),
  };
}

export function useSportTask(scope: SportScope, id: string | null) {
  return useQuery(sportTaskOptions(scope, id ?? "", Boolean(id)));
}
