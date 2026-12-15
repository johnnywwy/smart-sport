import { Button, Drawer } from "@heroui/react";
import "./RopeStudentSheet.css";

export type RopeStudentSheetTarget = {
  studentId: string;
  name: string;
  count: number | null;
  battery: number | null;
  stateLabel: string;
};

/**
 * 群控学生卡操作抽屉（1:1 还原设计稿 openRopeStudentSheet）：
 * 毛玻璃底部弹出，头部带关闭按钮，含「换满电备用绳 / 标记见习（恢复参训）/ 查看学生档案与协助绑绳 →」三动作。
 */
export function RopeStudentSheet({
  isOpen,
  target,
  onClose,
  onSwapRope,
  onToggleExempt,
  onOpenProfile,
}: {
  isOpen: boolean;
  target: RopeStudentSheetTarget | null;
  onClose: () => void;
  onSwapRope: (studentId: string) => void;
  onToggleExempt: (studentId: string, exempt: boolean) => void;
  onOpenProfile: (studentId: string) => void;
}) {
  const exempt = target?.stateLabel === "见习";
  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Backdrop variant="blur">
        <Drawer.Content placement="bottom">
          <Drawer.Dialog className="rope-student-sheet">
            <Drawer.Handle />
            {target ? (
              <>
                <Drawer.Header className="rope-student-sheet-head">
                  <div className="rope-student-sheet-head-row">
                    <div>
                      <Drawer.Heading className="rope-student-sheet-title">
                        {target.name} · {target.stateLabel}
                      </Drawer.Heading>
                      <p className="rope-student-sheet-sub">
                        电量{" "}
                        {target.battery != null ? `${target.battery}%` : "--"} ·
                        本轮{" "}
                        {target.count != null ? `${target.count} 次` : "--"}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      className="rope-student-sheet-close"
                      onPress={onClose}
                    >
                      关闭
                    </Button>
                  </div>
                </Drawer.Header>
                <Drawer.Body className="rope-student-sheet-body">
                  <div className="rope-student-sheet-actions">
                    <Button
                      variant="ghost"
                      className="rope-student-sheet-btn rope-student-sheet-btn--primary"
                      onPress={() => onSwapRope(target.studentId)}
                    >
                      换满电备用绳
                    </Button>
                    <Button
                      variant="ghost"
                      className="rope-student-sheet-btn rope-student-sheet-btn--secondary"
                      onPress={() => onToggleExempt(target.studentId, !exempt)}
                    >
                      {exempt ? "恢复参训" : "标记见习"}
                    </Button>
                  </div>
                  <Button
                    variant="ghost"
                    className="rope-student-sheet-profile"
                    onPress={() => onOpenProfile(target.studentId)}
                  >
                    查看学生档案与协助绑绳 →
                  </Button>
                </Drawer.Body>
              </>
            ) : null}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}
