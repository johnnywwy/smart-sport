import type {
  PromotionTransferCancel,
  PromotionTransferConfirm,
  PromotionTransferReject,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  cancelPromotion,
  confirmPromotion,
  refreshPromotions,
  rejectPromotion,
} from "./promotion-requests";
import type { TransferScope } from "./transfers-requests";

export function usePromotionMutations(scope: TransferScope) {
  const client = useQueryClient();
  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      const result = await action();
      if (!context.signal.aborted) {
        useApiEvents.getState().notifySuccess(message);
      }
      return result;
    } finally {
      await refreshPromotions(client, scope);
    }
  }
  return {
    confirm: (
      id: string,
      input: PromotionTransferConfirm,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => confirmPromotion(scope, id, input, context),
        "已确认接收，学生已在本校建档。",
        context,
      ),
    reject: (
      id: string,
      input: PromotionTransferReject,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => rejectPromotion(scope, id, input, context),
        "已拒绝接收，原学校会收到原因。",
        context,
      ),
    cancel: (
      id: string,
      input: PromotionTransferCancel,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => cancelPromotion(scope, id, input, context),
        "已撤回升学转入。",
        context,
      ),
  };
}
