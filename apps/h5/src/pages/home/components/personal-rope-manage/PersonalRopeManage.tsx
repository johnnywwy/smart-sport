import { Button, Drawer, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { useGuardianChildren } from "../../../../shared/hooks/mobile/use-guardian-children";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./PersonalRopeManage.css";

/**
 * 自购跳绳管理（1:1 还原设计稿 stuDevices / parentRopeBind）：
 * 学生模式：本人设备卡（编号/电量/已绑定徽标）+「绑定 / 更换跳绳」（底部抽屉输 SN，
 * 蓝牙扫描为敬请期待扩展项）+「解绑」；
 * 家长模式：按当前孩子展示设备或未绑提示，输入 SN 代孩子绑定（claim-personal）。
 * 两模式都只走真实 claim/unbind 接口，不伪造电量与绑定状态。
 */
export function PersonalRopeManage({
  mode,
  schoolIdOverride,
}: {
  mode: "student" | "parent";
  schoolIdOverride?: string;
}) {
  const childrenQuery = useGuardianChildren();
  const child =
    mode === "parent" ? (childrenQuery.data?.items[0] ?? null) : null;
  const schoolId = schoolIdOverride ?? child?.schoolId;
  const ropesQuery = usePersonalRopes(
    mode === "student" || Boolean(child),
    schoolId,
  );
  const claimMutation = useClaimPersonalRope(schoolId);
  const unbindMutation = useUnbindPersonalRope(schoolId);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [ropeCode, setRopeCode] = useState("");
  const [feedback, setFeedback] = useState("");

  const ropes = ropesQuery.data?.items ?? [];
  const displayRopes =
    mode === "parent" && child
      ? ropes.filter(
          (rope) =>
            child.studentId != null && rope.ownerStudentId === child.studentId,
        )
      : ropes;
  const bound = displayRopes[0] ?? null;

  const notify = (message: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(message, title);

  const doBind = async () => {
    setFeedback("");
    const code = ropeCode.trim();
    if (code.length < 2) {
      setFeedback("请输入绳柄编号");
      return;
    }
    try {
      await claimMutation.mutateAsync({ code });
      setRopeCode("");
      setSheetOpen(false);
      notify(
        mode === "parent" ? `已为孩子绑定 ${code}` : `自购跳绳 ${code} 已绑定`,
      );
    } catch (caught) {
      setFeedback(
        caught instanceof Error ? caught.message : "绑定失败，请重试。",
      );
    }
  };

  const doUnbind = async () => {
    if (!bound) return;
    setFeedback("");
    try {
      await unbindMutation.mutateAsync({
        deviceId: bound.id,
        version: bound.version,
      });
      notify(mode === "parent" ? "已解绑孩子自购跳绳" : "已解绑自购跳绳");
    } catch (caught) {
      setFeedback(
        caught instanceof Error ? caught.message : "解绑失败，请重试。",
      );
    }
  };

  if (mode === "parent" && childrenQuery.isLoading) {
    return (
      <p className="personal-rope-state" role="status">
        <Spinner size="sm" /> 正在加载孩子信息…
      </p>
    );
  }
  if (mode === "parent" && !child) {
    return (
      <p className="personal-rope-state">
        还没有绑定孩子，请先在「我的 →
        绑定孩子」完成绑定，再为孩子管理自购跳绳。
      </p>
    );
  }
  if (ropesQuery.isLoading && !schoolIdOverride) {
    return (
      <p className="personal-rope-state" role="status">
        <Spinner size="sm" /> 正在加载自购跳绳…
      </p>
    );
  }

  const heading =
    mode === "parent" && child
      ? `${child.studentName} 的自购智能跳绳`
      : "我的自购跳绳";

  return (
    <section className="personal-rope-manage" aria-label={heading}>
      <div className="personal-rope-card">
        <div className="personal-rope-card-head">
          <div>
            <h2>{heading}</h2>
            <p>
              {bound
                ? `电量 ${bound.battery != null ? `${bound.battery}%` : "--"} · 个人专属绳`
                : mode === "parent"
                  ? "尚未绑定自购跳绳，绑定后课外练习自动同步。"
                  : "点击下方输入绳柄编号绑定"}
            </p>
          </div>
          <span
            className={
              bound
                ? "personal-rope-badge personal-rope-badge--on"
                : "personal-rope-badge"
            }
          >
            {bound ? "已绑定" : "未绑定"}
          </span>
        </div>
        {bound ? <p className="personal-rope-sn">{bound.deviceSn}</p> : null}
        <div className="personal-rope-actions">
          <Button
            variant="primary"
            className="personal-rope-action"
            onPress={() => setSheetOpen(true)}
          >
            {mode === "parent" ? "绑定" : "绑定 / 更换跳绳"}
          </Button>
          <Button
            variant="secondary"
            className="personal-rope-action"
            isDisabled={!bound || unbindMutation.isPending}
            onPress={() => void doUnbind()}
          >
            解绑
          </Button>
        </div>
        {feedback ? (
          <p className="personal-rope-feedback" role="status">
            {feedback}
          </p>
        ) : null}
      </div>

      <Drawer
        isOpen={sheetOpen}
        onOpenChange={(open) => {
          if (!open) setSheetOpen(false);
        }}
      >
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="personal-rope-sheet">
              <Drawer.Handle />
              <Drawer.Header className="personal-rope-sheet-head">
                <div className="personal-rope-sheet-head-row">
                  <div>
                    <Drawer.Heading className="personal-rope-sheet-title">
                      绑定个人自购跳绳
                    </Drawer.Heading>
                    <p className="personal-rope-sheet-sub">
                      输入绳柄 SN 绑定，蓝牙直连扫描即将上线
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="personal-rope-sheet-close"
                    onPress={() => setSheetOpen(false)}
                  >
                    关闭
                  </Button>
                </div>
              </Drawer.Header>
              <Drawer.Body className="personal-rope-sheet-body">
                <div className="personal-rope-sheet-row">
                  <Input
                    aria-label="绳柄编号"
                    placeholder="输入绳柄编号如 SmartRope-S2 #9021"
                    value={ropeCode}
                    onChange={(e) => setRopeCode(e.target.value)}
                  />
                  <Button
                    variant="ghost"
                    className="personal-rope-sheet-confirm"
                    isDisabled={claimMutation.isPending}
                    onPress={() => void doBind()}
                  >
                    绑定
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  className="personal-rope-bluetooth"
                  onPress={() =>
                    notify(
                      "「蓝牙自动扫描配对」正在开发中，敬请期待",
                      "敬请期待",
                    )
                  }
                >
                  📡 扫描附近蓝牙跳绳（敬请期待）
                </Button>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </section>
  );
}
