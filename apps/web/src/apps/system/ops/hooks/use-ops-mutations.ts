import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  refreshOps,
  retryQueueFailure,
  retryTenantMigration,
} from "./ops-requests";

export function useOpsMutations(identityId: string) {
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
      await refreshOps(client, identityId);
    }
  }

  return {
    retryQueue: (
      datasource: string,
      id: string,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => retryQueueFailure(datasource, id, context),
        "死信已放回队列，等待重新投递。",
        context,
      ),
    retryTenant: (
      schoolId: string,
      version: number,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => retryTenantMigration(schoolId, version, context),
        "迁移重试已提交。",
        context,
      ),
  };
}
