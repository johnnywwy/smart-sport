import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  agentGrantOverviewListOptions,
  agentGrantOverviewOptionsOptions,
} from "./agent-grant-overview-requests";

export function useAgentGrantOverview(identityId: string, query: TableQuery) {
  return {
    list: useQuery(agentGrantOverviewListOptions(identityId, query)),
    options: useQuery(agentGrantOverviewOptionsOptions(identityId)),
  };
}

export function useAgentGrantOverviewQuery() {
  const [query, setQuery] = useState<TableQuery>(() => ({
    page: 1,
    pageSize: 20,
    keyword: "",
    filters: {},
    deleted: false,
  }));
  return { query, setQuery };
}
