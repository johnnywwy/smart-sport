import { Button, Chip, Spinner } from "@heroui/react";
import { DropZone } from "@heroui-pro/react/drop-zone";
import { ImportTemplateStep } from "../import-template-step/ImportTemplateStep";
import {
  IMPORT_ACCEPT,
  type ImportFeatureMeta,
} from "../import-wizard/import-state";
import "./ImportUploadStep.css";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function ImportUploadStep({
  meta,
  file,
  error,
  busy,
  onSelect,
  onClear,
  onSubmit,
}: {
  meta: ImportFeatureMeta;
  file: File | null;
  error: string | null;
  busy: boolean;
  onSelect: (file: File) => void;
  onClear: () => void;
  onSubmit: () => void;
}) {
  return (
    <section className="import-upload-step">
      <ImportTemplateStep meta={meta} />
      <DropZone className="import-drop-zone">
        <DropZone.Area className="import-drop-area">
          <DropZone.Icon />
          <DropZone.Label>拖拽文件到此处，或点击选择</DropZone.Label>
          <DropZone.Description>
            支持 .xlsx / .xls，单个文件不超过 20 MB
          </DropZone.Description>
          <DropZone.Trigger className="import-drop-trigger">
            选择文件
          </DropZone.Trigger>
        </DropZone.Area>
        <DropZone.Input
          accept={IMPORT_ACCEPT}
          aria-label="选择导入文件"
          onSelect={(files) => {
            const next = files[0];
            if (next) onSelect(next);
          }}
        />
      </DropZone>
      {file && (
        <div className="import-selected-file">
          <span className="import-selected-name">{file.name}</span>
          <Chip variant="soft">
            <Chip.Label>{formatSize(file.size)}</Chip.Label>
          </Chip>
          <Button variant="ghost" size="sm" isDisabled={busy} onPress={onClear}>
            移除
          </Button>
        </div>
      )}
      {error && (
        <p className="import-step-error" role="alert">
          {error}
        </p>
      )}
      <div className="import-step-actions">
        <Button variant="primary" isDisabled={!file || busy} onPress={onSubmit}>
          {busy && <Spinner size="sm" />}
          {busy ? "正在上传…" : "上传并核对数据"}
        </Button>
      </div>
    </section>
  );
}
