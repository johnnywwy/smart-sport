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
 * 底部弹出，含「换满电备用绳 / 标记见习（恢复参训）/ 查看学生档案」三动作。
 * 换绳与见习没有免登接口：换绳走现有「动态领绳」自动配对通道（按箱）；
 * 见习走真实考勤 leave。抽屉本身只上抛意图，页面层统一提交并提示结果。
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
      <Drawer.Backdrop>
        <Drawer.Content placement="bottom">
          <Drawer.Dialog className="rope-student-sheet">
            <Drawer.Handle />
            {target ? (
              <>
                <Drawer.Header>
                  <Drawer.Heading className="rope-student-sheet-title">
                    {target.name} · {target.stateLabel}
                  </Drawer.Heading>
                  <p className="rope-student-sheet-sub">
                    电量 {target.battery != null ? `${target.battery}%` : "--"}{" "}
                    · 本轮 {target.count != null ? `${target.count} 次` : "--"}
                  </p>
                </Drawer.Header>
                <Drawer.Body className="rope-student-sheet-body">
                  <div className="rope-student-sheet-actions">
                    <Button
                      variant="primary"
                      className="rope-student-sheet-btn"
                      onPress={() => onSwapRope(target.studentId)}
                    >
                      换满电备用绳
                    </Button>
                    <Button
                      variant="secondary"
                      className="rope-student-sheet-btn"
                      onPress={() => onToggleExempt(target.studentId, !exempt)}
                    >
                      {exempt ? "恢复参训" : "标记见习"}
                    </Button>
                  </div>
                  <Button
                    variant="outline"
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
