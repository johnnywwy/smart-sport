import { Button, Modal } from "@heroui/react";
import type { Student } from "@smart-sport/contracts";
import { useState } from "react";
import { MaskedField } from "../../../../../shared/components/masked-field/MaskedField";
import {
  revealStudentSensitive,
  type StudentScope,
} from "../../hooks/student-requests";
import {
  formatBirthdayDate,
  studentGenderLabel,
  studentStatusLabel,
} from "../../student-state";
import "./StudentDetailDialog.css";

export function StudentDetailDialog({
  student,
  scope,
  canViewSensitive,
  documentTypeLabel,
  onClose,
}: {
  student: Student;
  scope: StudentScope;
  canViewSensitive: boolean;
  documentTypeLabel: string;
  onClose: () => void;
}) {
  const [plainIdNo, setPlainIdNo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReveal = async () => {
    if (plainIdNo) {
      setPlainIdNo(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await revealStudentSensitive(scope, student.id);
      setPlainIdNo(result.idNo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "查看明文证件号失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className="student-detail-dialog">
            <Modal.Header>
              <Modal.Heading>学生详情 · {student.name}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <dl className="student-detail-grid">
                <div className="student-detail-item">
                  <dt>学号</dt>
                  <dd>{student.studentNo}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>姓名</dt>
                  <dd>{student.name}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>性别</dt>
                  <dd>{studentGenderLabel(student.gender)}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>出生日期</dt>
                  <dd>{formatBirthdayDate(student.birthday)}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>行政班</dt>
                  <dd>{student.className}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>学籍状态</dt>
                  <dd>{studentStatusLabel(student.status)}</dd>
                </div>
                <div className="student-detail-item student-detail-full">
                  <dt>所在教学班</dt>
                  <dd>
                    {student.teachingClasses.length > 0
                      ? student.teachingClasses.join("、")
                      : "未分班"}
                  </dd>
                </div>
                <div className="student-detail-item">
                  <dt>证件类型</dt>
                  <dd>{documentTypeLabel}</dd>
                </div>
                <div className="student-detail-item">
                  <dt>证件号</dt>
                  <dd className="student-detail-sensitive">
                    <MaskedField
                      masked={student.maskedIdNo}
                      plain={plainIdNo}
                      canReveal={canViewSensitive}
                      revealed={plainIdNo !== null}
                      onRevealedChange={(next) => {
                        if (next) void handleReveal();
                        else setPlainIdNo(null);
                      }}
                      revealAction={
                        canViewSensitive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            isPending={loading}
                            onPress={() => void handleReveal()}
                          >
                            {plainIdNo ? "隐藏明文" : "查看明文"}
                          </Button>
                        ) : null
                      }
                    />
                  </dd>
                </div>
              </dl>
              {error && (
                <div className="student-detail-error" role="alert">
                  {error}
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
