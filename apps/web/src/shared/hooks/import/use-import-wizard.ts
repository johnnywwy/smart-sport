import type {
  ClassCalendarQuery,
  ImportFeature,
  ImportMutationResult,
  ImportPreview,
  ImportUndoResult,
} from "@smart-sport/contracts";
import { useState } from "react";
import { ApiError } from "../../api/api-error";
import {
  type ImportStep,
  importFeatureMeta,
  validateImportFile,
} from "../../components/import-wizard/import-state";
import {
  confirmImport,
  loadImportPreview,
  loadResultFileUrl,
  undoImport,
  uploadImportFile,
} from "./import-requests";

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

/**
 * 导入向导的数据与状态机。放在 shared/hooks，让 shared/components 保持纯展示，
 * 页面只需把返回值展开给 `ImportWizard`。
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
  const [undoResult, setUndoResult] = useState<ImportUndoResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onRestart = () => {
    setStep("upload");
    setFile(null);
    setFileId(null);
    setPreview(null);
    setResult(null);
    setUndoResult(null);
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
      setStep("result");
      onChanged?.();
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
      const undone = await undoImport(schoolId, result.id, {
        version: result.version,
      });
      setUndoResult(undone);
      onChanged?.();
    } catch (cause) {
      setError(errorMessage(cause, "撤销失败，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  };

  const onDownloadFailures = async () => {
    if (!result?.resultFileId) return;
    setBusy(true);
    setError(null);
    try {
      const file = await loadResultFileUrl(schoolId, result.resultFileId);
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
    undoResult,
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
