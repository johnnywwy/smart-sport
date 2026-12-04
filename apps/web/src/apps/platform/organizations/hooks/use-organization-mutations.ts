import type {
  CreateOrganizationRequest,
  ToggleOrganizationRequest,
  UpdateOrganizationRequest,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createOrganization,
  refreshOrganizations,
  toggleOrganization,
  updateOrganization,
} from "./organization-requests";

export function useOrganizationMutations(identityId: string) {
  const client = useQueryClient();
  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      const result = await action();
      if (!context.signal.aborted)
        useApiEvents.getState().notifySuccess(message);
      return result;
    } finally {
      await refreshOrganizations(client, identityId);
    }
  }
  return {
    create: (
      input: CreateOrganizationRequest,
      context: FormSubmissionContext,
    ) =>
      mutate(() => createOrganization(input, context), "机构已新增。", context),
    update: (
      id: string,
      input: UpdateOrganizationRequest,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => updateOrganization(id, input, context),
        "机构已更新。",
        context,
      ),
    toggle: async (
      id: string,
      input: ToggleOrganizationRequest,
      signal?: AbortSignal,
    ) => {
      try {
        const result = await toggleOrganization(id, input, signal);
        if (!signal?.aborted)
          useApiEvents
            .getState()
            .notifySuccess(input.enabled ? "机构已启用。" : "机构已停用。");
        return result;
      } finally {
        await refreshOrganizations(client, identityId);
      }
    },
  };
}
