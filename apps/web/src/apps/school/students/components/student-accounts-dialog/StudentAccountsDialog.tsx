import { Button, Modal } from "@heroui/react";
import type { GeneratedStudentAccount } from "@smart-sport/contracts";
import "./StudentAccountsDialog.css";

/**
 * 学生账号生成/重置结果（T-207）：初始密码只在此弹窗出现一次，
 * 关闭后不可再查；明文不落审计，前端也不持久化。列表按学号排序展示，
 * 供学校打印或抄录后线下发放，学生首次登录强制改密。
 */
export function StudentAccountsDialog({
  accounts,
  pendingCount,
  onClose,
}: {
  accounts: readonly GeneratedStudentAccount[];
  pendingCount: number;
  onClose: () => void;
}) {
  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop isDismissable={false} isKeyboardDismissDisabled>
        <Modal.Container size="lg" placement="center" scroll="inside">
          <Modal.Dialog className="student-accounts-dialog">
            <Modal.Header className="student-accounts-header">
              <div>
                <Modal.Heading>学生登录账号已生成</Modal.Heading>
                <p>
                  本次生成 {accounts.length} 人
                  {pendingCount > 0
                    ? `，仍有 ${pendingCount} 人待生成（不在当前筛选或无权范围内不会处理）。`
                    : "，当前范围内已无待生成账号。"}
                  初始密码只显示这一次，请打印或抄录后发放；学生首次登录必须修改。
                </p>
              </div>
            </Modal.Header>
            <Modal.Body className="student-accounts-body">
              {accounts.length === 0 ? (
                <p className="student-accounts-empty">
                  当前范围内在读学生均已有登录账号，无需重复生成。
                </p>
              ) : (
                <div className="student-accounts-table-wrap">
                  <table className="student-accounts-table">
                    <caption>已生成的学生登录账号</caption>
                    <thead>
                      <tr>
                        <th scope="col">学号</th>
                        <th scope="col">姓名</th>
                        <th scope="col">登录账号</th>
                        <th scope="col">初始密码</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accounts.map((account) => (
                        <tr key={account.studentId}>
                          <td>{account.studentNo}</td>
                          <td>{account.name}</td>
                          <td>{account.username}</td>
                          <td>{account.initialPassword}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="primary" onPress={onClose}>
                我已保存，关闭
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
