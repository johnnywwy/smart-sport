import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { initialSubscriptionQuery } from "../subscription-state";
import {
  refreshSubscriptions,
  subscriptionCapabilitiesOptions,
  subscriptionDetailOptions,
  subscriptionRequestsOptions,
  subscriptionsListOptions,
} from "./subscription-requests";

export function useSubscriptions(identityId: string) {
  const [params, setParams] = useSearchParams();
  const schoolId = params.get("school");
  const [query, setQuery] = useState(initialSubscriptionQuery);
  const client = useQueryClient();
  const list = useQuery({
    ...subscriptionsListOptions(identityId, query),
    enabled: !schoolId,
  });
  const detail = useQuery(subscriptionDetailOptions(identityId, schoolId));
  const requests = useQuery(subscriptionRequestsOptions(identityId, schoolId));
  const capabilities = useQuery(
    subscriptionCapabilitiesOptions(identityId, schoolId),
  );
  return {
    schoolId,
    query,
    setQuery,
    list,
    detail,
    requests,
    capabilities,
    open: (id: string) => setParams({ school: id }),
    back: () => setParams({}),
    refresh: () => refreshSubscriptions(client, identityId),
  };
}
