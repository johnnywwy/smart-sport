import { Button, Label, Modal, Radio, RadioGroup } from "@heroui/react";
import type { CopyAssignmentsFromLastYear } from "@smart-sport/contracts";
import { useState } from "react";
import type { useTeacherMutations } from "../../hooks/use-teacher-mutations";
import "./AssignmentCopyDialog.css";

export function AssignmentCopyDialog({
  mutations,
  onClose,
}: {
  mutations: ReturnType<typeof useTeacherMutations>;
  onClose: () => void;
}) {
  const [mode, setMode] =
    useState<CopyAssignmentsFromLastYear["mode"]>("skip_existing");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setPending(true);
    setError(null);
    const controller = new AbortController();
    try {
      await mutations.copyAssignmentsFromLastYear(
        { mode },
        { idempotencyKey: crypto.randomUUID(), signal: controller.signal },
      );
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "复制上学年任课失败，请稍后重试。",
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
          <Modal.Dialog className="assignment-copy-dialog">
            <Modal.Header>
              <Modal.Heading>复制上学年任课</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="assignment-copy-body">
              <p className="assignment-copy-hint">
                将上一学年未毕业行政班与在职教师的任课关系复制到当前学年。
              </p>
              <RadioGroup
                aria-label="复制方式"
                value={mode}
                isDisabled={pending}
                onChange={(next) =>
                  setMode(next as CopyAssignmentsFromLastYear["mode"])
                }
                className="assignment-copy-modes"
              >
                <Radio value="skip_existing">
                  <Radio.Content>
                    <Radio.Control>
                      <Radio.Indicator />
                    </Radio.Control>
                    <Label>跳过当前学年已有任课（推荐）</Label>
                  </Radio.Content>
                </Radio>
                <Radio value="replace">
                  <Radio.Content>
                    <Radio.Control>
                      <Radio.Indicator />
                    </Radio.Control>
                    <Label>替换当前范围内已有行政班任课</Label>
                  </Radio.Content>
                </Radio>
              </RadioGroup>
              {error && (
                <p className="assignment-copy-error" role="alert">
                  {error}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="assignment-copy-actions">
              <Button
                variant="secondary"
                isDisabled={pending}
                onPress={onClose}
              >
                取消
              </Button>
              <Button variant="primary" isPending={pending} onPress={confirm}>
                确认复制
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
