import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
  loadMobileIdentities,
  selectMobileIdentity,
} from "../../shared/auth/mobile-auth-requests";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { useMobileLogout } from "../../shared/hooks/mobile/use-change-password";
import { useMobileIdentities } from "../../shared/hooks/mobile/use-mobile-identities";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { useApiEvents } from "../../shared/stores/api-events";
import { useSession } from "../../shared/stores/session";
import { identityToneClass } from "../identity-select/components/identity-card/IdentityCard";
import { ProfileForm } from "./components/profile-form/ProfileForm";
import "./ProfilePage.css";

/** 我的（T-212）：身份信息、切换身份（清缓存）、修改密码与退出登录。 */
export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useSession((s) => s.currentIdentity);
  const clearSession = useSession((s) => s.clearSession);
  const identitiesQuery = useMobileIdentities();
  const logout = useMobileLogout();
  const unread = useUnreadCount();
  const [showPasswordForm, setShowPasswordForm] = useState(false);

  const identities = identitiesQuery.data?.groups.flatMap((g) => g.items) ?? [];
  const others = identities.filter((item) => item.id !== identity?.id);

  const switchIdentity = async (identityId: string) => {
    await selectMobileIdentity(identityId);
    // 切换身份必须清空全部缓存（AGENTS 规则 24），防止看到上一身份的数据。
    queryClient.clear();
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

  return (
    <MobileShell title="我的" identityType={identity?.type} unread={unread}>
      <main className="profile-page">
        <section className="profile-head" aria-label="当前身份">
          <div className="profile-avatar" aria-hidden="true">
            {identity?.orgName.slice(0, 1) ?? "智"}
          </div>
          <div className="profile-head-main">
            <p className="profile-org">{identity?.orgName ?? "—"}</p>
            <p className="profile-sub">
              {[identity?.departmentName, identity?.title]
                .filter(Boolean)
                .join(" · ") || "—"}
            </p>
          </div>
          {identity ? (
            <span className={identityToneClass(identity.type)}>
              {identity.typeName}
            </span>
          ) : null}
        </section>

        {identity?.type === "parent" ? (
          <CellGroup>
            <Cell
              title="我的孩子"
              value="去查看"
              onPress={() => void navigate("/")}
            />
          </CellGroup>
        ) : null}
        {identity?.type === "student" ? (
          <CellGroup>
            <Cell
              title="家长绑定码"
              value="查看绑定码"
              onPress={() => void navigate("/")}
            />
          </CellGroup>
        ) : null}

        {others.length > 0 ? (
          <section aria-label="切换身份">
            <h2 className="profile-section-title">切换身份</h2>
            <CellGroup>
              {others.map((item) => (
                <Cell
                  key={item.id}
                  title={item.orgName}
                  value={item.typeName}
                  isDisabled={!item.available}
                  onPress={() => void switchIdentity(item.id)}
                />
              ))}
            </CellGroup>
          </section>
        ) : null}

        <section aria-label="账号设置">
          <h2 className="profile-section-title">账号设置</h2>
          <CellGroup>
            <Cell
              title="修改密码"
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
        </section>

        <Button
          variant="outline"
          className="profile-logout"
          isDisabled={logout.isPending}
          onPress={() => void doLogout()}
        >
          退出登录
        </Button>
        <p className="profile-hint">
          切换身份会清空全部缓存；退出登录只退出移动端，后台会话不受影响。
        </p>
      </main>
    </MobileShell>
  );
}
