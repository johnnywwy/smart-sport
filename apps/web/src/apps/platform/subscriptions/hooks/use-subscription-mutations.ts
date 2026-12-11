import type {
  SubscriptionRequestApprove,
  SubscriptionRequestCreate,
  SubscriptionRequestReject,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  approveSubscriptionRequest,
  createSubscriptionRequest,
  refreshSubscriptions,
  rejectSubscriptionRequest,
} from "./subscription-requests";

export function useSubscriptionMutations(identityId: string) {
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
      await refreshSubscriptions(client, identityId);
    }
  }
  return {
    create: (
      schoolId: string,
      input: SubscriptionRequestCreate,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => createSubscriptionRequest(schoolId, input, context),
        "申请已提交，等待审核通过后生效。",
        context,
      ),
    approve: (
      schoolId: string,
      id: string,
      input: SubscriptionRequestApprove,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => approveSubscriptionRequest(schoolId, id, input, context),
        "已通过申请，应用与服务期立即生效。",
        context,
      ),
    reject: (
      schoolId: string,
      id: string,
      input: SubscriptionRequestReject,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => rejectSubscriptionRequest(schoolId, id, input, context),
        "已驳回申请，发起人将收到通知。",
        context,
      ),
  };
}
