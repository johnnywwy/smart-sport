import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type TransferScope,
  transferCapabilitiesOptions,
  transferClassOptions,
  transferListOptions,
} from "./transfers-requests";

export function useTransfers(scope: TransferScope, query: TableQuery) {
  return {
    list: useQuery(transferListOptions(scope, query)),
    capabilities: useQuery(transferCapabilitiesOptions(scope)),
  };
}

export function useTransferClassOptions(scope: TransferScope) {
  return useQuery(transferClassOptions(scope));
}
