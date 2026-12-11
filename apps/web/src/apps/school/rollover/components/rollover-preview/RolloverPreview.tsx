import { Button, Spinner } from "@heroui/react";
import type { RolloverPreview as RolloverPreviewData } from "@smart-sport/contracts";
import {
  formatRolloverNumber,
  rolloverRetentionLabel,
} from "../../rollover-state";
import "./RolloverPreview.css";

export function RolloverPreview({
  preview,
  loading,
  error,
  onRetry,
  onAdd,
  onRemove,
}: {
  preview: RolloverPreviewData | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onAdd: () => void;
  onRemove: (studentId: string) => void;
}) {
  if (loading && !preview) {
    return (
      <div className="rollover-preview-loading" role="status">
        <Spinner size="sm" /> 正在计算各年级去向…
      </div>
    );
  }
  if (error || !preview) {
    return (
      <div className="rollover-preview-loading" role="alert">
        <span>预览计算失败。</span>
        <Button variant="secondary" onPress={onRetry}>
          重试
        </Button>
      </div>
    );
  }
  return (
    <div className="rollover-preview">
      <div className="rollover-preview-table">
        <div className="rollover-preview-row rollover-preview-head">
          <span>现在</span>
          <span>升级后</span>
          <span>升年级</span>
          <span>毕业</span>
        </div>
        {preview.grades.map((row) => (
          <div
            className="rollover-preview-row"
            key={`${row.stage}-${row.entryYear}-${row.grade}`}
          >
            <span>{row.grade}</span>
            <span className="rollover-preview-next">{row.nextGrade}</span>
            <span>
              {row.promoting > 0 ? formatRolloverNumber(row.promoting) : "—"}
            </span>
            <span>
              {row.graduating > 0 ? formatRolloverNumber(row.graduating) : "—"}
            </span>
          </div>
        ))}
      </div>
      <p className="rollover-preview-note">
        班级整体平移，班名里的年级跟着变。新的一年级会补建{" "}
        {formatRolloverNumber(preview.emptyClasses.length)}{" "}
        个空班，升级后再导入新生。
      </p>
      <div className="rollover-preview-retained">
        <div className="rollover-preview-retained-head">不跟着升级的学生</div>
        {preview.retained.length === 0 ? (
          <p className="rollover-preview-empty">暂无指定留级或休学的学生。</p>
        ) : (
          <ul className="rollover-preview-retained-list">
            {preview.retained.map((student) => (
              <li key={student.studentId} className="rollover-retained-item">
                <span className="rollover-retained-name">
                  {student.name} · {student.className}
                </span>
                <span className="rollover-retained-reason">
                  {rolloverRetentionLabel(student.reason)}
                </span>
                <Button
                  variant="ghost"
                  className="rollover-retained-remove"
                  onPress={() => onRemove(student.studentId)}
                >
                  移出
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" onPress={onAdd}>
          添加学生
        </Button>
      </div>
    </div>
  );
}
