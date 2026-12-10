import { Button, Drawer } from "@heroui/react";
import type { ReactNode } from "react";
import "./ActionSheet.css";

export type ActionSheetItem = {
  id: string;
  label: string;
  description?: string;
  isDanger?: boolean;
  isDisabled?: boolean;
};

/**
 * 移动端底部选择面板（T-211）：基于 HeroUI Drawer 从底部弹出，
 * 选项走 HeroUI Button，点遮罩或取消可关闭；选中后回调并关闭。
 * 安全区在容器底部预留，避免手势条遮挡取消按钮。
 */
export function ActionSheet({
  isOpen,
  title,
  items,
  onSelect,
  onClose,
  footer,
}: {
  isOpen: boolean;
  title?: string;
  items: readonly ActionSheetItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
  footer?: ReactNode;
}) {
  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Backdrop>
        <Drawer.Content placement="bottom">
          <Drawer.Dialog className="h5-action-sheet">
            <Drawer.Handle />
            {title ? (
              <Drawer.Header>
                <Drawer.Heading>{title}</Drawer.Heading>
              </Drawer.Header>
            ) : null}
            <Drawer.Body className="h5-action-sheet-body">
              {items.map((item) => (
                <Button
                  key={item.id}
                  variant="ghost"
                  className="h5-action-sheet-item"
                  isDisabled={item.isDisabled ?? false}
                  onPress={() => {
                    onSelect(item.id);
                    onClose();
                  }}
                >
                  <span className="h5-action-sheet-main">
                    <span
                      className={
                        item.isDanger
                          ? "h5-action-sheet-label h5-action-sheet-label--danger"
                          : "h5-action-sheet-label"
                      }
                    >
                      {item.label}
                    </span>
                    {item.description ? (
                      <span className="h5-action-sheet-description">
                        {item.description}
                      </span>
                    ) : null}
                  </span>
                </Button>
              ))}
            </Drawer.Body>
            <Drawer.Footer className="h5-action-sheet-footer">
              {footer ?? (
                <Button
                  variant="secondary"
                  className="h5-action-sheet-cancel"
                  onPress={onClose}
                >
                  取消
                </Button>
              )}
            </Drawer.Footer>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}
