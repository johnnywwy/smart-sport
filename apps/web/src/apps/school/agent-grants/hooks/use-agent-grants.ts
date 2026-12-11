import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type AgentGrantScope,
  agentGrantListOptions,
  agentGrantOptionsOptions,
} from "./agent-grant-requests";

export function useAgentGrants(scope: AgentGrantScope, query: TableQuery) {
  return {
    list: useQuery(agentGrantListOptions(scope, query)),
    options: useQuery(agentGrantOptionsOptions(scope)),
  };
}
