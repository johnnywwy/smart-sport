import { Button } from "@heroui/react";
import type {
  ImportBatch,
  ImportMutationResult,
  ImportPreview,
  ImportUndoResult,
} from "@smart-sport/contracts";
import { ImportPreviewStep } from "../import-preview-step/ImportPreviewStep";
import { ImportResultStep } from "../import-result-step/ImportResultStep";
import { ImportUploadStep } from "../import-upload-step/ImportUploadStep";
import { StepFlow } from "../step-flow/StepFlow";
import type { ImportFeatureMeta, ImportStep } from "./import-state";
import "./ImportWizard.css";

const steps = ["上传表格", "核对数据", "导入结果"] as const;
const stepIndex: Record<ImportStep, number> = {
  upload: 1,
  preview: 2,
  result: 3,
};

export type ImportWizardProps = {
  meta: ImportFeatureMeta;
  step: ImportStep;
  file: File | null;
  preview: ImportPreview | null;
  result: ImportMutationResult | null;
  batch: ImportBatch | null;
  undoResult: ImportUndoResult | null;
  busy: boolean;
  error: string | null;
  onSelectFile: (file: File) => void;
  onClearFile: () => void;
  onUpload: () => void;
  onConfirm: () => void;
  onBack: () => void;
  onUndo: () => void;
  onDownloadFailures: () => void;
  onRestart: () => void;
  onExit: () => void;
};

/** 纯展示：数据、请求与状态机由 `useImportWizard` 提供。 */
export function ImportWizard({
  meta,
  step,
  file,
  preview,
  result,
  batch,
  undoResult,
  busy,
  error,
  onSelectFile,
  onClearFile,
  onUpload,
  onConfirm,
  onBack,
  onUndo,
  onDownloadFailures,
  onRestart,
  onExit,
}: ImportWizardProps) {
  return (
    <section className="import-wizard">
      <header className="import-wizard-heading">
        <div>
          <h1>{meta.title}</h1>
          <p>上传表格 → 核对数据 → 导入结果；确认前不会写入任何数据。</p>
        </div>
        <Button variant="ghost" onPress={onExit}>
          返回列表
        </Button>
      </header>
      <StepFlow steps={steps} current={stepIndex[step]}>
        {step === "upload" && (
          <ImportUploadStep
            meta={meta}
            file={file}
            error={error}
            busy={busy}
            onSelect={onSelectFile}
            onClear={onClearFile}
            onSubmit={onUpload}
          />
        )}
        {step === "preview" && preview && (
          <ImportPreviewStep
            preview={preview}
            busy={busy}
            error={error}
            onConfirm={onConfirm}
            onBack={onBack}
          />
        )}
        {step === "result" && result && (
          <ImportResultStep
            meta={meta}
            result={result}
            batch={batch}
            undoResult={undoResult}
            busy={busy}
            error={error}
            onUndo={onUndo}
            onDownloadFailures={onDownloadFailures}
            onRestart={onRestart}
            onExit={onExit}
          />
        )}
      </StepFlow>
    </section>
  );
}
