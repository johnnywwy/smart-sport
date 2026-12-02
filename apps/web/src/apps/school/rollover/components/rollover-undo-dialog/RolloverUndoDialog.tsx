import { Button, Modal } from "@heroui/react";
import type { Rollover } from "@smart-sport/contracts";
import { useState } from "react";
import type { useRolloverMutations } from "../../hooks/use-rollover-mutations";
import { formatRolloverDate } from "../../rollover-state";
import "./RolloverUndoDialog.css";

export function RolloverUndoDialog({
  rollover,
  mutations,
  onClose,
}: {
  rollover: Rollover;
  mutations: ReturnType<typeof useRolloverMutations>;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setPending(true);
    setError(null);
    const controller = new AbortController();
    try {
      await mutations.undo(
        { version: rollover.version },
        { idempotencyKey: crypto.randomUUID(), signal: controller.signal },
      );
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "撤回失败，请稍后重试。",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <Modal.Backdrop
        isDismissable={!pending}
        isKeyboardDismissDisabled={pending}
      >
        <Modal.Container size="sm" placement="center">
          <Modal.Dialog className="rollover-undo-dialog">
            <Modal.Header>
              <Modal.Heading>撤回这次学年升级？</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="rollover-undo-body">
              <p className="rollover-undo-hint">
                撤回会回到升级前的状态，这 7
                天里在新学年做的调班和任课修改会丢失。
              </p>
              {rollover.undoDeadline && (
                <p className="rollover-undo-deadline">
                  撤回截止：{formatRolloverDate(rollover.undoDeadline)}
                </p>
              )}
              {error && (
                <p className="rollover-undo-error" role="alert">
                  {error}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="rollover-undo-actions">
              <Button
                variant="secondary"
                isDisabled={pending}
                onPress={onClose}
              >
                取消
              </Button>
              <Button variant="danger" isPending={pending} onPress={confirm}>
                确认撤回
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
