import { Button, Modal } from "@heroui/react";
import type { Organization } from "@smart-sport/contracts";
import { useState } from "react";
import type { useOrganizationMutations } from "../../hooks/use-organization-mutations";
import "./OrganizationToggleDialog.css";

export function OrganizationToggleDialog({
  row,
  mutations,
  onClose,
}: {
  row: Organization;
  mutations: ReturnType<typeof useOrganizationMutations>;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabling = row.status === 0;

  const confirm = async () => {
    setPending(true);
    setError(null);
    try {
      await mutations.toggle(row.id, {
        enabled: enabling,
        version: row.version,
      });
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "操作失败，请稍后重试。",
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
          <Modal.Dialog className="organization-toggle-dialog">
            <Modal.Header>
              <Modal.Heading>
                {enabling ? "启用机构" : "停用机构"}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="organization-toggle-body">
              <p>
                确认{enabling ? "启用" : "停用"}机构 <strong>{row.name}</strong>{" "}
                吗？
                {enabling
                  ? "启用后该机构可以重新登录并管理其范围。"
                  : "停用后该机构将无法登录，历史数据不受影响。"}
              </p>
              {error && (
                <p className="organization-toggle-error" role="alert">
                  {error}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="organization-toggle-actions">
              <Button
                variant="secondary"
                isDisabled={pending}
                onPress={onClose}
              >
                取消
              </Button>
              <Button
                variant={enabling ? "primary" : "danger"}
                isPending={pending}
                onPress={confirm}
              >
                确认{enabling ? "启用" : "停用"}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
