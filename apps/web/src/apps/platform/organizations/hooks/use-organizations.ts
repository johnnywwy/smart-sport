import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { initialOrganizationQuery } from "../organization-state";
import {
  organizationCapabilitiesOptions,
  organizationsListOptions,
} from "./organization-requests";

export function useOrganizations(identityId: string) {
  const [query, setQuery] = useState(initialOrganizationQuery);
  const list = useQuery(organizationsListOptions(identityId, query));
  const capabilities = useQuery(organizationCapabilitiesOptions(identityId));
  return { query, setQuery, list, capabilities };
}
