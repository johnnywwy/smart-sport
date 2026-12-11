import { Button, Modal } from "@heroui/react";
import type { UserSessionItem } from "@smart-sport/contracts";
import { useState } from "react";
import "./RevokeSessionDialog.css";

export function RevokeSessionDialog({
  row,
  pending,
  onClose,
  onConfirm,
}: {
  row: UserSessionItem | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: (sessionId: string) => void;
}) {
  const [error, setError] = useState("");
  if (!row) return null;
  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className="revoke-session-dialog">
            <Modal.Header>
              <Modal.Heading>下线这个设备会话？</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="revoke-session-desc">
                下线后，这个设备上的登录会立即失效，需要重新登录。当前设备不会受影响。
              </p>
              <p className="revoke-session-meta">
                {row.identity
                  ? `${row.identity.orgName} · ${row.identity.typeName}`
                  : "尚未选择组织"}
                {row.ip ? ` · ${row.ip}` : ""}
              </p>
              {error ? (
                <p role="alert" className="revoke-session-error">
                  {error}
                </p>
              ) : null}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" onPress={onClose} isDisabled={pending}>
                取消
              </Button>
              <Button
                variant="danger"
                onPress={() => {
                  setError("");
                  onConfirm(row.id);
                }}
                isPending={pending}
              >
                确认下线
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
