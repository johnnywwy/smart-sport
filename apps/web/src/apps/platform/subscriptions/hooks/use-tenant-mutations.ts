import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { refreshSubscriptions } from "./subscription-requests";
import {
  archiveTenantSchool,
  destroyTenantSchool,
  exportTenantSchool,
  refreshTenant,
} from "./tenant-requests";

export function useTenantMutations(
  identityId: string,
  schoolId: string | null,
) {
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
      await refreshTenant(client, identityId, schoolId);
      await refreshSubscriptions(client, identityId);
    }
  }

  return {
    exportSchool: (context: FormSubmissionContext) =>
      mutate(
        () => exportTenantSchool(schoolId as string, context),
        "全量导出任务已登记，请在任务中心查看进度与压缩包。",
        context,
      ),
    archive: (version: number, context: FormSubmissionContext) =>
      mutate(
        () => archiveTenantSchool(schoolId as string, version, context),
        "学校库已归档，数据完整保留。",
        context,
      ),
    destroy: (version: number, context: FormSubmissionContext) =>
      mutate(
        () => destroyTenantSchool(schoolId as string, version, context),
        "学校库已销毁。",
        context,
      ),
  };
}
