import type {
  ClassCalendarQuery,
  ImportBatch,
  ImportFeature,
  ImportMutationResult,
  ImportPreview,
} from "@smart-sport/contracts";
import { useRef, useState } from "react";
import { ApiError } from "../../api/api-error";
import {
  type ImportStep,
  importFeatureMeta,
  validateImportFile,
} from "../../components/import-wizard/import-state";
import {
  confirmImport,
  loadImportBatch,
  loadImportPreview,
  loadResultFileUrl,
  undoImport,
  uploadImportFile,
} from "./import-requests";

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

const pollIntervalMs = 1500;
const pollAttempts = 80;

function isBatchPending(status: ImportBatch["status"]) {
  return (
    status === "previewed" || status === "importing" || status === "undoing"
  );
}

/**
 * 导入向导的数据与状态机。确认后请求线程只登记 `importing` 批次，
 * 这里轮询批次详情直到终态，再把失败行文件与撤销入口展示给用户。
 */
export function useImportWizard({
  feature,
  schoolId,
  calendar,
  onChanged,
  onExit,
}: {
  feature: ImportFeature;
  schoolId: string;
  calendar?: ClassCalendarQuery;
  onChanged?: () => void;
  onExit: () => void;
}) {
  const meta = importFeatureMeta[feature];
  const [step, setStep] = useState<ImportStep>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportMutationResult | null>(null);
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollToken = useRef(0);

  const onRestart = () => {
    pollToken.current += 1;
    setStep("upload");
    setFile(null);
    setFileId(null);
    setPreview(null);
    setResult(null);
    setBatch(null);
    setError(null);
  };

  const onSelectFile = (next: File) => {
    const message = validateImportFile(next);
    if (message) {
      setError(message);
      setFile(null);
      return;
    }
    setError(null);
    setFile(next);
  };

  const onClearFile = () => {
    setFile(null);
    setFileId(null);
    setError(null);
  };

  const onBack = () => {
    setStep("upload");
    setError(null);
  };

  const onUpload = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const stored = await uploadImportFile(schoolId, file);
      const loaded = await loadImportPreview(schoolId, feature, stored.id);
      setFileId(stored.id);
      setPreview(loaded);
      setStep("preview");
    } catch (cause) {
      setError(errorMessage(cause, "上传或解析失败，请重试。"));
    } finally {
      setBusy(false);
    }
  };

  /** 轮询批次终态（含撤销）；用户重启或退出后旧轮询自动失效。 */
  const watchBatch = async (batchId: string) => {
    pollToken.current += 1;
    const token = pollToken.current;
    for (let attempt = 0; attempt < pollAttempts; attempt += 1) {
      const detail = await loadImportBatch(schoolId, batchId);
      if (pollToken.current !== token) return;
      setBatch(detail);
      if (!isBatchPending(detail.status)) {
        onChanged?.();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  };

  const onConfirm = async () => {
    if (!fileId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await confirmImport(schoolId, {
        feature,
        fileId,
        ...(meta.requiresCalendar && calendar
          ? {
              academicYearId: calendar.academicYearId,
              semesterId: calendar.semesterId,
            }
          : {}),
        version: 0,
      });
      setResult(created);
      setBatch(null);
      setStep("result");
      onChanged?.();
      void watchBatch(created.id).catch(() =>
        setError("批次状态查询失败，请返回列表后在任务中心查看。"),
      );
    } catch (cause) {
      setError(errorMessage(cause, "导入失败，请修正后重试。"));
    } finally {
      setBusy(false);
    }
  };

  const onUndo = async () => {
    if (!result) return;
    setBusy(true);
    setError(null);
    try {
      const next = await undoImport(schoolId, result.id, {
        version: batch?.version ?? result.version,
      });
      setBatch(next);
      onChanged?.();
      void watchBatch(next.id).catch(() =>
        setError("撤销状态查询失败，请返回列表后重试。"),
      );
    } catch (cause) {
      setError(errorMessage(cause, "撤销失败，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  };

  const onDownloadFailures = async () => {
    const resultFileId = batch?.resultFileId ?? result?.resultFileId;
    if (!resultFileId) return;
    setBusy(true);
    setError(null);
    try {
      const file = await loadResultFileUrl(schoolId, resultFileId);
      window.location.assign(file.url);
    } catch (cause) {
      setError(errorMessage(cause, "失败行文件获取失败，请重试。"));
    } finally {
      setBusy(false);
    }
  };

  return {
    meta,
    step,
    file,
    preview,
    result,
    batch,
    busy,
    error,
    onSelectFile,
    onClearFile,
    onUpload: () => void onUpload(),
    onConfirm: () => void onConfirm(),
    onBack,
    onUndo: () => void onUndo(),
    onDownloadFailures: () => void onDownloadFailures(),
    onRestart,
    onExit,
  };
}
