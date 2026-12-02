import { AlertDialog, Button, Chip, Spinner } from "@heroui/react";
import type {
  ImportMutationResult,
  ImportUndoResult,
} from "@smart-sport/contracts";
import { useState } from "react";
import type { ImportFeatureMeta } from "../import-wizard/import-state";
import "./ImportResultStep.css";

export function ImportResultStep({
  meta,
  result,
  undoResult,
  busy,
  error,
  onUndo,
  onDownloadFailures,
  onRestart,
  onExit,
}: {
  meta: ImportFeatureMeta;
  result: ImportMutationResult;
  undoResult: ImportUndoResult | null;
  busy: boolean;
  error: string | null;
  onUndo: () => void;
  onDownloadFailures: () => void;
  onRestart: () => void;
  onExit: () => void;
}) {
  const [undoOpen, setUndoOpen] = useState(false);
  return (
    <section className="import-result-step">
      <div className="import-result-summary">
        <strong>{meta.title}完成</strong>
        <p>
          批次编号已生成，可在 24
          小时内撤销本批新增的记录。更新过的已有记录不会回退。
        </p>
        {result.failedCount > 0 && result.resultFileId && (
          <p className="import-result-failed">
            {`本批 ${result.failedCount} 行未能写入，可下载失败行文件修改后重新上传。`}
          </p>
        )}
      </div>
      {undoResult ? (
        <div className="import-result-undone" role="status">
          <p>
            已撤销 {undoResult.undoneCount} 条本批新增记录。
            {undoResult.skippedCount > 0 &&
              `其中 ${undoResult.skippedCount} 条因被引用或状态变化未能撤销。`}
          </p>
          {undoResult.skipped.length > 0 && (
            <ul>
              {undoResult.skipped.map((item) => (
                <li key={item.id}>
                  {item.id}：{item.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="import-result-actions">
          <Chip variant="soft">
            <Chip.Label>批次 {result.id.slice(0, 8)}</Chip.Label>
          </Chip>
          <AlertDialog isOpen={undoOpen} onOpenChange={setUndoOpen}>
            <Button variant="danger-soft" isDisabled={busy}>
              撤销本批
            </Button>
            <AlertDialog.Backdrop>
              <AlertDialog.Container>
                <AlertDialog.Dialog>
                  <AlertDialog.Header>
                    <AlertDialog.Heading>
                      确认撤销本批导入？
                    </AlertDialog.Heading>
                  </AlertDialog.Header>
                  <AlertDialog.Body>
                    只会软删除本批新增的记录；已被其他数据引用的记录会跳过并列出原因。本批更新过的已有记录不会回退。
                  </AlertDialog.Body>
                  <AlertDialog.Footer>
                    <Button
                      variant="secondary"
                      onPress={() => setUndoOpen(false)}
                    >
                      取消
                    </Button>
                    <Button
                      variant="danger"
                      isDisabled={busy}
                      onPress={() => {
                        setUndoOpen(false);
                        onUndo();
                      }}
                    >
                      确认撤销
                    </Button>
                  </AlertDialog.Footer>
                </AlertDialog.Dialog>
              </AlertDialog.Container>
            </AlertDialog.Backdrop>
          </AlertDialog>
        </div>
      )}
      {error && (
        <p className="import-step-error" role="alert">
          {error}
        </p>
      )}
      <div className="import-step-actions">
        {result.failedCount > 0 && result.resultFileId && (
          <Button
            className="import-result-download"
            variant="secondary"
            isDisabled={busy}
            onPress={onDownloadFailures}
          >
            下载失败行
          </Button>
        )}
        <Button variant="secondary" isDisabled={busy} onPress={onRestart}>
          {busy && <Spinner size="sm" />}
          继续导入其他文件
        </Button>
        <Button variant="primary" isDisabled={busy} onPress={onExit}>
          返回列表
        </Button>
      </div>
    </section>
  );
}
