import type {
  CreateAgentGrant,
  RevokeAgentGrant,
  UpdateAgentGrant,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  type AgentGrantScope,
  createAgentGrant,
  refreshAgentGrants,
  revokeAgentGrant,
  updateAgentGrant,
} from "./agent-grant-requests";

export function useAgentGrantMutations(scope: AgentGrantScope) {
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
      await refreshAgentGrants(client, scope);
    }
  }
  return {
    create: (input: CreateAgentGrant, context: FormSubmissionContext) =>
      mutate(
        () => createAgentGrant(scope, input, context),
        "授权已生效，代理商可以按授权范围协助操作。",
        context,
      ),
    update: (
      id: string,
      input: UpdateAgentGrant,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => updateAgentGrant(scope, id, input, context),
        "授权已调整，马上生效。",
        context,
      ),
    revoke: (
      id: string,
      input: RevokeAgentGrant,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => revokeAgentGrant(scope, id, input, context),
        "已收回授权，对方马上不能再查看或操作本校数据。",
        context,
      ),
  };
}
