import { Button, Modal, Spinner } from "@heroui/react";
import type { CreateClass } from "@smart-sport/contracts";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import type { ClassScope } from "../../hooks/class-requests";
import { useClassCandidates } from "../../hooks/use-class-candidates";
import { CreateClassForm } from "../create-class-form/CreateClassForm";
export function CreateClassDialog({
  scope,
  onClose,
  onSubmit,
}: {
  scope: ClassScope;
  onClose: () => void;
  onSubmit: (
    values: CreateClass,
    context: FormSubmissionContext,
  ) => Promise<void>;
}) {
  const candidates = useClassCandidates(scope);
  // 后台候选刷新不卸载已有草稿；失败和撤权禁用提交，实际保存仍由后端重验。
  if (candidates.data)
    return (
      <CreateClassForm
        scopeKey={JSON.stringify(scope)}
        grades={candidates.data.grades}
        structure={candidates.data}
        disabled={
          candidates.isError ||
          candidates.isFetching ||
          !candidates.data.canCreate
        }
        {...(candidates.isError || !candidates.data.canCreate
          ? {
              notice: {
                message: candidates.isError
                  ? "可新增年级校验失败，草稿已保留，请重新校验。"
                  : "当前没有可新增的班级范围。请检查权限、学校服务及大学院系专业配置。",
                retry: () => void candidates.refetch(),
              },
            }
          : {})}
        onClose={onClose}
        onSubmit={onSubmit}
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
          <Modal.Dialog className="form-dialog">
            <Modal.Header>
              <Modal.Heading>新增班级</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              {candidates.isPending ? (
                <div role="status">
                  <Spinner size="sm" />
                  正在加载可新增年级…
                </div>
              ) : (
                <div role="alert">
                  可新增年级加载失败。
                  <Button
                    variant="secondary"
                    onPress={() => void candidates.refetch()}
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
