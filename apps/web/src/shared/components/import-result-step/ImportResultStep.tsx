import { AlertDialog, Button, Chip, Spinner } from "@heroui/react";
import type { ImportBatch, ImportMutationResult } from "@smart-sport/contracts";
import { useState } from "react";
import type { ImportFeatureMeta } from "../import-wizard/import-state";
import "./ImportResultStep.css";

export function ImportResultStep({
  meta,
  result,
  batch,
  busy,
  error,
  onUndo,
  onDownloadFailures,
  onRestart,
  onExit,
}: {
  meta: ImportFeatureMeta;
  result: ImportMutationResult;
  batch: ImportBatch | null;
  busy: boolean;
  error: string | null;
  onUndo: () => void;
  onDownloadFailures: () => void;
  onRestart: () => void;
  onExit: () => void;
}) {
  const [undoOpen, setUndoOpen] = useState(false);
  const running =
    !batch || batch.status === "importing" || batch.status === "previewed";
  const undoing = batch?.status === "undoing";
  const undone = batch?.status === "undone";
  const done = batch?.status === "done";
  const failedBatch = batch?.status === "failed";
  const failedCount = batch?.skippedCount ?? result.failedCount;
  const resultFileId = batch?.resultFileId ?? result.resultFileId;
  return (
    <section className="import-result-step">
      <div className="import-result-summary">
        <strong>
          {running && "正在导入…"}
          {undoing && "正在撤销…"}
          {undone && "已撤销"}
          {done && `${meta.title}完成`}
          {failedBatch && `${meta.title}失败`}
        </strong>
        {running && (
          <p>批次已登记，正在后台写入数据；完成后可在此撤销本批新增的记录。</p>
        )}
        {undoing && <p>正在撤销本批新增的记录，完成后会在此列出结果。</p>}
        {undone && <p>本批新增的记录已撤销；更新过的已有记录不会回退。</p>}
        {done && (
          <p>
            批次编号已生成，可在 24
            小时内撤销本批新增的记录。更新过的已有记录不会回退。
          </p>
        )}
        {failedBatch && <p>本批未写入任何数据，请修正后重新上传。</p>}
        {done && failedCount > 0 && resultFileId && (
          <p className="import-result-failed">
            {`本批 ${failedCount} 行未能写入，可下载失败行文件修改后重新上传。`}
          </p>
        )}
      </div>
      {undone && batch ? (
        <div className="import-result-undone" role="status">
          <p>
            已撤销 {batch.undoneCount} 条本批新增记录。
            {batch.undoSkipped.length > 0 &&
              `其中 ${batch.undoSkipped.length} 条因被引用或状态变化未能撤销。`}
          </p>
          {batch.undoSkipped.length > 0 && (
            <ul>
              {batch.undoSkipped.map((item) => (
                <li key={item.id}>
                  {item.id}：{item.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : undoing ? (
        <div className="import-result-actions">
          <Chip variant="soft">
            <Chip.Label>批次 {result.id.slice(0, 8)}</Chip.Label>
          </Chip>
          <Spinner size="sm" />
          <span>正在撤销…</span>
        </div>
      ) : done ? (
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
      ) : (
        <div className="import-result-actions">
          <Chip variant="soft">
            <Chip.Label>批次 {result.id.slice(0, 8)}</Chip.Label>
          </Chip>
          {running && <Spinner size="sm" />}
        </div>
      )}
      {error && (
        <p className="import-step-error" role="alert">
          {error}
        </p>
      )}
      <div className="import-step-actions">
        {done && failedCount > 0 && resultFileId && (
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
