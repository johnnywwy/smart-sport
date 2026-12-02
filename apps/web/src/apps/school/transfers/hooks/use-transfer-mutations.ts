import type {
  TransferApprove,
  TransferCancel,
  TransferCreate,
  TransferReject,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  approveTransfer,
  cancelTransfer,
  createTransfer,
  refreshTransfers,
  rejectTransfer,
  type TransferScope,
} from "./transfers-requests";

export function useTransferMutations(scope: TransferScope) {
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
      await refreshTransfers(client, scope);
    }
  }
  return {
    create: (input: TransferCreate, context: FormSubmissionContext) =>
      mutate(
        () => createTransfer(scope, input, context),
        "已发起转入申请，等待原学校确认。",
        context,
      ),
    approve: (
      id: string,
      input: TransferApprove,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => approveTransfer(scope, id, input, context),
        "已同意转出，对方学校会收到通知。",
        context,
      ),
    reject: (
      id: string,
      input: TransferReject,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => rejectTransfer(scope, id, input, context),
        "已拒绝，对方学校会收到原因。",
        context,
      ),
    cancel: (
      id: string,
      input: TransferCancel,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => cancelTransfer(scope, id, input, context),
        "已撤回转入申请。",
        context,
      ),
  };
}
