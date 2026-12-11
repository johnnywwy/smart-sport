import type {
  AgentGrantMutationResult,
  CreateAgentGrant,
  RevokeAgentGrant,
} from "@smart-sport/contracts";
import { useState } from "react";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import type { AgentGrantScope } from "./agent-grant-requests";
import { useAgentGrantMutations } from "./use-agent-grant-mutations";

export type AgentGrantFlowStep = 1 | 2 | 3;

/**
 * 代理商授权三步流程：设置授权 → 已生效 → 收回确认。
 * 提交前不写库，授权与收回都走真实接口。
 */
export function useAgentGrantFlow(scope: AgentGrantScope) {
  const mutations = useAgentGrantMutations(scope);
  const [step, setStep] = useState<AgentGrantFlowStep>(1);
  const [created, setCreated] = useState<AgentGrantMutationResult | null>(null);
  const [submitted, setSubmitted] = useState<CreateAgentGrant | null>(null);
  const [revoked, setRevoked] = useState<AgentGrantMutationResult | null>(null);

  async function submit(
    input: CreateAgentGrant,
    context: FormSubmissionContext,
  ) {
    const result = await mutations.create(input, context);
    setCreated(result);
    setSubmitted(input);
    setStep(2);
    return result;
  }

  async function revoke(
    id: string,
    input: RevokeAgentGrant,
    context: FormSubmissionContext,
  ) {
    const result = await mutations.revoke(id, input, context);
    setRevoked(result);
    return result;
  }

  function restart() {
    setStep(1);
    setCreated(null);
    setSubmitted(null);
    setRevoked(null);
  }

  return {
    step,
    created,
    submitted,
    revoked,
    mutations,
    submit,
    revoke,
    toRevokeStep: () => setStep(3),
    restart,
  };
}
