import { Button, Modal, Spinner } from "@heroui/react";
import type { UpdateClass } from "@smart-sport/contracts";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import type { ClassScope } from "../../hooks/class-requests";
import { useClass } from "../../hooks/use-class";
import { ClassDetail } from "../class-detail/ClassDetail";
import { ClassDialog } from "../class-dialog/ClassDialog";
import type { ClassTarget } from "../class-list/ClassList";
export function ClassRecord({
  scope,
  target,
  onClose,
  onSave,
  onDelete,
}: {
  scope: ClassScope;
  target: ClassTarget;
  onClose: () => void;
  onSave: (
    values: UpdateClass,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onDelete: (version: number, context: FormSubmissionContext) => Promise<void>;
}) {
  const detail = useClass(scope, target.id);
  const row = detail.isError ? undefined : detail.data;
  if (row && target.mode === "view")
    return <ClassDetail row={row} onClose={onClose} />;
  if (row && target.mode !== "view")
    return (
      <ClassDialog
        scopeKey={JSON.stringify([scope, target])}
        row={row}
        mode={target.mode}
        onClose={onClose}
        onSave={onSave}
        onDelete={onDelete}
        onReload={detail.reload}
      />
    );
  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container size="lg" placement="center">
          <Modal.Dialog className="class-detail">
            <Modal.Header>
              <Modal.Heading>班级详情</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              {detail.isPending ? (
                <div role="status">
                  <Spinner size="sm" />
                  正在加载班级…
                </div>
              ) : (
                <div role="alert">
                  班级详情加载失败，记录可能已删除或当前无权查看。
                  <Button
                    variant="secondary"
                    onPress={() => void detail.refetch()}
                  >
                    重试
                  </Button>
                </div>
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={onClose}>
                关闭
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
