import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import { promotionListOptions } from "./promotion-requests";
import type { TransferScope } from "./transfers-requests";

export function usePromotions(scope: TransferScope, query: TableQuery) {
  return { list: useQuery(promotionListOptions(scope, query)) };
}
