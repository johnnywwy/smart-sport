import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type RopeScope,
  ropeBoxesOptions,
  ropeDevicesOptions,
  ropeSessionOptions,
  ropeSessionRecordsOptions,
  ropeSessionsOptions,
} from "./rope-requests";

export function useRopeLedger(
  scope: RopeScope,
  boxesQuery: TableQuery,
  devicesQuery: TableQuery,
) {
  return {
    boxes: useQuery(ropeBoxesOptions(scope, boxesQuery)),
    devices: useQuery(ropeDevicesOptions(scope, devicesQuery)),
  };
}

export function useRopeSessions(scope: RopeScope, query: TableQuery) {
  return useQuery(ropeSessionsOptions(scope, query));
}

export function useRopeSession(scope: RopeScope, id: string | null) {
  return useQuery(ropeSessionOptions(scope, id, Boolean(id)));
}

export function useRopeSessionRecords(scope: RopeScope, id: string | null) {
  return useQuery(ropeSessionRecordsOptions(scope, id, Boolean(id)));
}
