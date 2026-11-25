import { Button, Modal } from "@heroui/react";
import type { Teacher } from "@smart-sport/contracts";
import { useState } from "react";
import type { useTeacherMutations } from "../../hooks/use-teacher-mutations";
import "./TeacherDeleteDialog.css";

export function TeacherDeleteDialog({
  teacher,
  mutations,
  onClose,
}: {
  teacher: Teacher;
  mutations: ReturnType<typeof useTeacherMutations>;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setPending(true);
    setError(null);
    try {
      await mutations.remove(teacher.id, teacher.version);
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "停用失败，请稍后重试。",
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
          <Modal.Dialog className="teacher-delete-dialog">
            <Modal.Header>
              <Modal.Heading>停用教师</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="teacher-delete-body">
              <p>
                确认停用教师 <strong>{teacher.name}</strong>{" "}
                的本校教师身份吗？停用后该教师将无法以本校教师身份登录。
              </p>
              {error && (
                <p className="teacher-delete-error" role="alert">
                  {error}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="teacher-delete-actions">
              <Button
                variant="secondary"
                isDisabled={pending}
                onPress={onClose}
              >
                取消
              </Button>
              <Button variant="danger" isPending={pending} onPress={confirm}>
                确认停用
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
