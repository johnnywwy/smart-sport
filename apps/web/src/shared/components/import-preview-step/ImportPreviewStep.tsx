import { Button, Chip, Spinner, Table } from "@heroui/react";
import type { ImportPreview } from "@smart-sport/contracts";
import {
  confirmBlockedReason,
  previewRowStatusLabel,
} from "../import-wizard/import-state";
import "./ImportPreviewStep.css";

const previewLimit = 200;

export function summarizeValues(values: Record<string, string>) {
  const entries = Object.entries(values).filter(([, value]) => value !== "");
  if (entries.length === 0) return "（空行）";
  return entries
    .slice(0, 6)
    .map(([key, value]) => `${key}：${value}`)
    .join(" ");
}

export function ImportPreviewStep({
  preview,
  busy,
  error,
  onConfirm,
  onBack,
}: {
  preview: ImportPreview;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const blocked = confirmBlockedReason(preview);
  const rows = preview.rows.slice(0, previewLimit);
  const truncated = preview.rows.length > previewLimit;
  return (
    <section className="import-preview-step">
      <div className="import-preview-summary">
        <Chip variant="soft">
          <Chip.Label>总行数 {preview.total}</Chip.Label>
        </Chip>
        <Chip color="accent" variant="soft">
          <Chip.Label>可导入 {preview.valid}</Chip.Label>
        </Chip>
        <Chip
          color={preview.invalid + preview.duplicate > 0 ? "danger" : "default"}
          variant="soft"
        >
          <Chip.Label>有问题 {preview.invalid + preview.duplicate}</Chip.Label>
        </Chip>
        <span className="import-preview-file">{preview.filename}</span>
      </div>
      {blocked && (
        <p className="import-preview-blocked" role="alert">
          {blocked}
        </p>
      )}
      <Table className="import-preview-table">
        <Table.ScrollContainer>
          <Table.Content aria-label="导入数据核对" selectionMode="none">
            <Table.Header>
              <Table.Column id="row" isRowHeader>
                行号
              </Table.Column>
              <Table.Column id="status">状态</Table.Column>
              <Table.Column id="content">内容</Table.Column>
              <Table.Column id="errors">问题</Table.Column>
            </Table.Header>
            <Table.Body items={rows.map((row) => ({ id: row.row, ...row }))}>
              {(row) => (
                <Table.Row id={row.id}>
                  <Table.Cell>{row.row}</Table.Cell>
                  <Table.Cell>{previewRowStatusLabel(row.status)}</Table.Cell>
                  <Table.Cell>{summarizeValues(row.values)}</Table.Cell>
                  <Table.Cell>
                    {row.errors.length > 0 ? row.errors.join("；") : "—"}
                  </Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
      {truncated && (
        <p className="import-preview-truncated">
          仅显示前 {previewLimit} 行，完整问题请在修正后重新上传。
        </p>
      )}
      {error && (
        <p className="import-step-error" role="alert">
          {error}
        </p>
      )}
      <div className="import-step-actions">
        <Button variant="secondary" isDisabled={busy} onPress={onBack}>
          重新上传
        </Button>
        <Button
          variant="primary"
          isDisabled={busy || blocked !== null}
          onPress={onConfirm}
        >
          {busy && <Spinner size="sm" />}
          {busy ? "正在导入…" : `确认导入可用的 ${preview.valid} 行`}
        </Button>
      </div>
    </section>
  );
}
