import { Button, Modal } from "@heroui/react";
import type { College } from "@smart-sport/contracts";
import type { CollegeTarget } from "../../college-state";
import type { CollegeScope } from "../../hooks/college-requests";
import { useCollegeEditor } from "../../hooks/use-college-editor";
import { CollegeForm } from "../college-form/CollegeForm";
import { MajorForm } from "../major-form/MajorForm";
import { ResourceState } from "../resource-state/ResourceState";
export function ResourceEditor({
  scope,
  target,
  college,
  onClose,
  onDeleted,
}: {
  scope: CollegeScope;
  target: CollegeTarget;
  college?: College;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const data = useCollegeEditor(scope, target, college?.id);
  const ready =
    target.mode === "create"
      ? !data.loading && !data.error
      : target.kind === "college"
        ? !!data.college
        : !!data.major;
  const scopeKey = JSON.stringify([scope, target, college?.id]);
  const notice = data.notice ? (
    <ResourceState compact message={data.notice} onRetry={data.retry} />
  ) : undefined;
  if (ready && target.kind === "college")
    return (
      <CollegeForm
        scopeKey={scopeKey}
        target={target}
        {...(data.college ? { row: data.college } : {})}
        disabled={data.disabled}
        onClose={onClose}
        mutations={data.mutations}
        onReload={data.reloadCollege}
        onDeleted={onDeleted}
        notice={notice}
      />
    );
  if (ready && target.kind === "major" && college)
    return (
      <MajorForm
        scopeKey={scopeKey}
        target={target}
        college={college}
        {...(data.major ? { row: data.major } : {})}
        disabled={data.disabled}
        onClose={onClose}
        mutations={data.mutations}
        onReload={data.reloadMajor}
        notice={notice}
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
              <Modal.Heading>
                {target.kind === "college" ? "学院" : "专业"}
              </Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              <ResourceState
                loading={data.loading}
                message={
                  data.loading
                    ? "正在校验操作权限…"
                    : "记录加载失败，可能已删除或当前无权操作。"
                }
                {...(!data.loading ? { onRetry: data.retry } : {})}
              />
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
