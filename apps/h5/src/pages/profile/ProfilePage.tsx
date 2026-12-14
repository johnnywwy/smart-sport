import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { selectMobileIdentity } from "../../shared/auth/mobile-auth-requests";
import { ActionSheet } from "../../shared/components/action-sheet/ActionSheet";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { useMobileLogout } from "../../shared/hooks/mobile/use-change-password";
import { useMobileIdentities } from "../../shared/hooks/mobile/use-mobile-identities";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { useApiEvents } from "../../shared/stores/api-events";
import { useSession } from "../../shared/stores/session";
import { ProfileForm } from "./components/profile-form/ProfileForm";
import "./ProfilePage.css";

/**
 * 我的（1:1 还原设计稿方案 B）：
 * 顶部白卡（彩色圆头像 + 姓名/身份 + 切换身份小胶囊）+ 统一白色分组设置卡 + 纯白红字退出当前登录按钮。
 */
export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useSession((s) => s.currentIdentity);
  const clearSession = useSession((s) => s.clearSession);
  const identitiesQuery = useMobileIdentities();
  const logout = useMobileLogout();
  const unread = useUnreadCount();
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const identities = identitiesQuery.data?.groups.flatMap((g) => g.items) ?? [];
  const others = identities.filter(
    (item) => item.id !== identity?.id && item.available,
  );

  const switchIdentity = async (identityId: string) => {
    await selectMobileIdentity(identityId);
    queryClient.clear();
    setSheetOpen(false);
    void navigate("/", { replace: true });
  };

  const doLogout = async () => {
    try {
      await logout.mutateAsync();
    } catch {
      // 登出失败也清本地会话，避免卡在已失效页面。
    }
    clearSession();
    queryClient.clear();
    void navigate("/login", { replace: true });
  };

  const avatarClass =
    identity?.type === "student"
      ? "profile-avatar profile-avatar--student"
      : identity?.type === "parent"
        ? "profile-avatar profile-avatar--parent"
        : "profile-avatar";

  const roleLine = identity
    ? [identity.typeName, identity.departmentName || identity.title]
        .filter(Boolean)
        .join(" · ")
    : "—";

  return (
    <MobileShell title="我的" identityType={identity?.type} unread={unread}>
      <main className="profile-page">
        <section className="profile-card" aria-label="当前身份">
          <div className="profile-card-left">
            <div className={avatarClass} aria-hidden="true">
              {identity?.orgName.slice(0, 1) ?? "智"}
            </div>
            <div className="profile-head-main">
              <p className="profile-name">{identity?.orgName ?? "—"}</p>
              <p className="profile-sub">{roleLine}</p>
              <p className="profile-desc">
                {identity?.type === "teacher"
                  ? "支持课堂群控、班级成绩与作业管理"
                  : identity?.type === "parent"
                    ? "支持多孩跨校切换与运动成长查看"
                    : "个人运动打卡与跳绳成绩记录"}
              </p>
            </div>
          </div>
          {others.length > 0 ? (
            <Button
              variant="ghost"
              className="profile-switch-pill"
              onPress={() => setSheetOpen(true)}
            >
              切换身份
            </Button>
          ) : null}
        </section>

        <CellGroup>
          {identity?.type === "teacher" ? (
            <Cell
              title="跳绳课堂与设备"
              description="进入课堂群控台、建场考勤与连麦 PK"
              onPress={() => void navigate("/classroom")}
            />
          ) : null}
          {identity?.type === "parent" ? (
            <Cell
              title="我的孩子"
              description="查看已绑定孩子成绩与绑定新孩子"
              onPress={() => void navigate("/grades")}
            />
          ) : null}
          {identity?.type === "student" ? (
            <Cell
              title="我的自购跳绳"
              description="绑定或解绑个人专属智能跳绳"
              onPress={() => void navigate("/sports")}
            />
          ) : null}
          <Cell
            title="切换组织 / 身份"
            description={
              others.length > 0
                ? `可切换 ${others.length} 个其他移动端身份`
                : "支持教师、家长、学生多身份切换"
            }
            onPress={() => {
              if (others.length > 0) setSheetOpen(true);
              else
                useApiEvents
                  .getState()
                  .notifySuccess("当前账号仅有一个移动端身份。", "无需切换");
            }}
          />
          <Cell
            title="修改登录密码"
            description="定期修改保障账号安全"
            value={showPasswordForm ? "收起" : ""}
            onPress={() => setShowPasswordForm((v) => !v)}
          />
        </CellGroup>

        {showPasswordForm ? (
          <div className="profile-password-box">
            <ProfileForm
              onDone={() => {
                setShowPasswordForm(false);
                useApiEvents
                  .getState()
                  .notifySuccess(
                    "密码已修改，其他设备需重新登录。",
                    "修改成功",
                  );
              }}
            />
          </div>
        ) : null}

        <Button
          variant="ghost"
          className="profile-logout"
          isDisabled={logout.isPending}
          onPress={() => void doLogout()}
        >
          退出当前登录
        </Button>

        <ActionSheet
          isOpen={sheetOpen}
          title="切换当前身份"
          onClose={() => setSheetOpen(false)}
          items={others.map((item) => ({
            id: item.id,
            label: `${item.typeName} · ${item.orgName}`,
          }))}
          onSelect={(id) => void switchIdentity(id)}
        />
      </main>
    </MobileShell>
  );
}
