import { Button, Checkbox, Label, Modal } from "@heroui/react";
import "./ExportDialog.css";

/**
 * 导出确认弹窗：说明导出范围，按权限决定是否允许包含明文敏感信息。
 * 所有交互组件来自 HeroUI，样式由本组件目录维护。
 */
export function ExportDialog({
  open,
  label,
  canViewSensitive,
  includeSensitive,
  busy,
  onIncludeSensitiveChange,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  label: string;
  canViewSensitive: boolean;
  includeSensitive: boolean;
  busy: boolean;
  onIncludeSensitiveChange: (next: boolean) => void;
  onOpenChange: (next: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Modal isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container size="md" placement="center">
          <Modal.Dialog className="export-dialog">
            <Modal.Header>
              <Modal.Heading>导出{label}</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              <div className="export-dialog-content">
                <p className="export-dialog-text">
                  将按当前查询条件导出全部可见数据，生成私有文件并记录操作日志。
                  文件 24 小时后自动清理。
                </p>
                {canViewSensitive && (
                  <div className="export-dialog-checkbox">
                    <Checkbox
                      isSelected={includeSensitive}
                      onChange={onIncludeSensitiveChange}
                    >
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        <Label>包含明文敏感信息（会记入操作日志）</Label>
                      </Checkbox.Content>
                    </Checkbox>
                  </div>
                )}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <Button
                variant="secondary"
                isDisabled={busy}
                onPress={() => onOpenChange(false)}
              >
                取消
              </Button>
              <Button variant="primary" isDisabled={busy} onPress={onConfirm}>
                {busy ? "正在导出…" : "确认导出"}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
