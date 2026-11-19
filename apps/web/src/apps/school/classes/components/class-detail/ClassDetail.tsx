import { Button, Modal } from "@heroui/react";
import type { AdministrativeClass } from "@smart-sport/contracts";
import { ClassTeachers } from "../class-teachers/ClassTeachers";
import "./ClassDetail.css";
export function ClassDetail({
  row,
  onClose,
}: {
  row: AdministrativeClass;
  onClose: () => void;
}) {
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
              <Modal.Heading>{row.displayName}</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              <dl>
                <div>
                  <dt>年级</dt>
                  <dd>{row.gradeName}</dd>
                </div>
                <div>
                  <dt>入学年份</dt>
                  <dd>{row.entryYear}</dd>
                </div>
                <div>
                  <dt>班主任</dt>
                  <dd>
                    <ClassTeachers row={row} kind="head" />
                  </dd>
                </div>
                <div>
                  <dt>体育教师</dt>
                  <dd>
                    <ClassTeachers row={row} kind="pe" />
                  </dd>
                </div>
                <div>
                  <dt>学生数</dt>
                  <dd>{row.studentCount} 人</dd>
                </div>
                <div>
                  <dt>状态</dt>
                  <dd>{row.status === 1 ? "启用" : "停用"}</dd>
                </div>
                {row.college && (
                  <div>
                    <dt>学院</dt>
                    <dd>{row.college.name}</dd>
                  </div>
                )}
                {row.major && (
                  <div>
                    <dt>专业</dt>
                    <dd>{row.major.name}</dd>
                  </div>
                )}
              </dl>
              <p>
                学生数与任课信息对应当前所选学年。学生名单入口将在学生管理接入后开放。
              </p>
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
