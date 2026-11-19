import type { OnboardingDraft } from "@smart-sport/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { initialOnboardingQuery } from "../onboarding-state";
import {
  onboardingCapabilitiesOptions,
  onboardingDetailOptions,
  onboardingListOptions,
} from "./onboarding-requests";
export function useOnboarding(identityId: string) {
  const [params, setParams] = useSearchParams();
  const id = params.get("draft");
  const [query, setQuery] = useState(initialOnboardingQuery);
  const client = useQueryClient();
  const options = useQuery(onboardingCapabilitiesOptions(identityId));
  const list = useQuery({
    ...onboardingListOptions(identityId, query),
    enabled: !id,
  });
  const detail = useQuery(onboardingDetailOptions(identityId, id));
  function open(row: OnboardingDraft) {
    client.setQueryData(
      onboardingDetailOptions(identityId, row.id).queryKey,
      row,
    );
    setParams({ draft: row.id });
  }
  return {
    id,
    query,
    setQuery,
    list,
    detail,
    options,
    open,
    back: () => setParams({}),
    updated: async (row: OnboardingDraft) => {
      client.setQueryData(
        onboardingDetailOptions(identityId, row.id).queryKey,
        row,
      );
      await client.invalidateQueries({
        queryKey: [identityId, "onboarding-list"],
      });
      for (const key of [
        "scope-schools",
        "school-profile",
        "members",
        "member-options",
      ])
        void client.invalidateQueries({ queryKey: [identityId, key] });
    },
  };
}
