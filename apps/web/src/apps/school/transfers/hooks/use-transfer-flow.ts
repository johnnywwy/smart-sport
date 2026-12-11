import type {
  StudentCheckResult,
  Transfer,
  TransferCreate,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../../../shared/api/api-error";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import {
  checkTransferStudent,
  type TransferScope,
  transferDetailOptions,
} from "./transfers-requests";
import { useTransferMutations } from "./use-transfer-mutations";

export type TransferFlowStep = 1 | 2 | 3 | 4;
export type TransferLookup = { idType: string; idNo: string };

/**
 * 转入四步流程：查找学生 → 填写信息 → 等待原学校确认 → 完成。
 * 步骤推进只由真实接口结果驱动，查重不通过不允许进入下一步。
 */
export function useTransferFlow(scope: TransferScope) {
  const client = useQueryClient();
  const mutations = useTransferMutations(scope);
  const [step, setStep] = useState<TransferFlowStep>(1);
  const [lookup, setLookup] = useState<TransferLookup | null>(null);
  const [checkResult, setCheckResult] = useState<StudentCheckResult | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [created, setCreated] = useState<Transfer | null>(null);
  const [current, setCurrent] = useState<Transfer | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const transfer = current ?? created;

  async function lookupStudent(input: TransferLookup) {
    setChecking(true);
    setCheckError(null);
    try {
      const result = await checkTransferStudent(scope, input);
      setLookup(input);
      setCheckResult(result);
      return result;
    } catch (error) {
      setLookup(null);
      setCheckResult(null);
      setCheckError(
        error instanceof ApiError ? error.message : "查重失败，请稍后重试。",
      );
      return null;
    } finally {
      setChecking(false);
    }
  }

  function toInfoStep() {
    if (checkResult?.status === "studying_elsewhere") setStep(2);
  }

  function backToLookup() {
    setStep(1);
  }

  async function submit(input: TransferCreate, context: FormSubmissionContext) {
    const result = await mutations.create(input, context);
    setCreated(result);
    setCurrent(result);
    setStep(3);
    return result;
  }

  async function refresh() {
    if (!transfer) return null;
    setRefreshing(true);
    try {
      const next = await client.fetchQuery(
        transferDetailOptions(scope, transfer.id),
      );
      setCurrent(next);
      if (next.status !== "pending") setStep(4);
      return next;
    } finally {
      setRefreshing(false);
    }
  }

  async function cancelCurrent(context: FormSubmissionContext) {
    if (!transfer) return null;
    const next = await mutations.cancel(
      transfer.id,
      { version: transfer.version },
      context,
    );
    setCurrent(next);
    setStep(4);
    return next;
  }

  function restart() {
    setStep(1);
    setLookup(null);
    setCheckResult(null);
    setCheckError(null);
    setCreated(null);
    setCurrent(null);
  }

  return {
    step,
    lookup,
    checkResult,
    checking,
    checkError,
    transfer,
    refreshing,
    mutations,
    lookupStudent,
    toInfoStep,
    backToLookup,
    submit,
    refresh,
    cancelCurrent,
    restart,
  };
}
