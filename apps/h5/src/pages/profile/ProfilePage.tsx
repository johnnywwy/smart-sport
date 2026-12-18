import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { selectMobileIdentity } from "../../shared/auth/mobile-auth-requests";
import { Cell, CellGroup } from "../../shared/components/cell/Cell";
import { IdentitySheet } from "../../shared/components/identity-sheet/IdentitySheet";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { useMobileLogout } from "../../shared/hooks/mobile/use-change-password";
import { useGuardianChildren } from "../../shared/hooks/mobile/use-guardian-children";
import {
  useRefreshBindCode,
  useSchoolPoolRopes,
  useStudentBindCode,
} from "../../shared/hooks/mobile/use-mobile-extras";
import { useMobileIdentities } from "../../shared/hooks/mobile/use-mobile-identities";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { usePersonalRopes } from "../../shared/hooks/mobile/use-personal-rope";
import { useTeacherClasses } from "../../shared/hooks/mobile/use-teacher-classes";
import { useApiEvents } from "../../shared/stores/api-events";
import { useSession } from "../../shared/stores/session";
import { BindChildForm } from "../home/components/bind-child-form/BindChildForm";
import { PersonalRopeManage } from "../home/components/personal-rope-manage/PersonalRopeManage";
import { ProfileForm } from "./components/profile-form/ProfileForm";
import "./ProfilePage.css";

/**
 * 我的（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 顶部白卡（彩色圆头像 + 姓名/身份 + 切换身份胶囊）+ 角色专属功能 + 切换组织/改密码 + 纯白红字退出登录。
 */
export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useSession((s) => s.currentIdentity);
  const clearSession = useSession((s) => s.clearSession);
  const identitiesQuery = useMobileIdentities();
  const logout = useMobileLogout();
  const unread = useUnreadCount();

  const isTeacher = identity?.type === "teacher";
  const isStudent = identity?.type === "student";
  const isParent = identity?.type === "parent";

  const poolRopes = useSchoolPoolRopes(isTeacher);
  const adminClasses = useTeacherClasses("admin");
  const teachingClasses = useTeacherClasses("teaching");
  const personalRopes = usePersonalRopes(isStudent);
  const bindCode = useStudentBindCode(isStudent);
  const refreshCode = useRefreshBindCode();
  const childrenQuery = useGuardianChildren();

  const [searchParams, setSearchParams] = useSearchParams();
  const [subView, setSubView] = useState<
    "none" | "password" | "bindChild" | "myRopes" | "childRopes"
  >(() => {
    const sub = searchParams.get("sub");
    if (
      sub === "password" ||
      sub === "bindChild" ||
      sub === "myRopes" ||
      sub === "childRopes"
    ) {
      return sub;
    }
    return "none";
  });
  const closeSubView = () => {
    setSubView("none");
    if (searchParams.get("sub")) {
      setSearchParams({}, { replace: true });
    }
  };
  const [sheetOpen, setSheetOpen] = useState(false);

  const identities = identitiesQuery.data?.groups.flatMap((g) => g.items) ?? [];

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

  if (subView === "myRopes") {
    return (
      <MobileShell
        title="自购跳绳管理"
        identityType={identity?.type}
        onBack={closeSubView}
      >
        <main className="profile-page">
          <PersonalRopeManage mode="student" />
        </main>
      </MobileShell>
    );
  }

  if (subView === "childRopes") {
    return (
      <MobileShell
        title="孩子自购跳绳"
        identityType={identity?.type}
        onBack={closeSubView}
      >
        <main className="profile-page">
          <PersonalRopeManage mode="parent" />
        </main>
      </MobileShell>
    );
  }

  if (subView === "password") {
    return (
      <MobileShell
        title="修改登录密码"
        identityType={identity?.type}
        onBack={closeSubView}
      >
        <main className="profile-page">
          <div className="profile-password-box">
            <ProfileForm
              onDone={() => {
                setSubView("none");
                useApiEvents
                  .getState()
                  .notifySuccess(
                    "密码已修改，其他设备需重新登录。",
                    "修改成功",
                  );
              }}
            />
          </div>
        </main>
      </MobileShell>
    );
  }

  if (subView === "bindChild") {
    return (
      <MobileShell
        title="绑定孩子"
        identityType={identity?.type}
        onBack={closeSubView}
      >
        <main className="profile-page">
          <div className="profile-password-box">
            <BindChildForm
              onBound={() => {
                setSubView("none");
                void childrenQuery.refetch();
                useApiEvents
                  .getState()
                  .notifySuccess(
                    "孩子绑定成功，可在首页切换查看。",
                    "绑定成功",
                  );
              }}
            />
          </div>
        </main>
      </MobileShell>
    );
  }

  const avatarClass = isStudent
    ? "profile-avatar profile-avatar--student"
    : isParent
      ? "profile-avatar profile-avatar--parent"
      : "profile-avatar";

  const roleLine = identity
    ? [identity.typeName, identity.departmentName || identity.title]
        .filter(Boolean)
        .join(" · ")
    : "—";

  const poolList = poolRopes.data?.items ?? [];
  const lowCnt = poolList.filter(
    (d) => d.status === "low_battery" || (d.battery != null && d.battery < 20),
  ).length;
  const faultCnt = poolList.filter(
    (d) => d.status === "offline" || d.status === "maintenance",
  ).length;

  const myRope = personalRopes.data?.items[0];
  const children = isParent ? (childrenQuery.data?.items ?? []) : [];

  const teacherItems = [
    ...(adminClasses.query.data?.items ?? []),
    ...(teachingClasses.query.data?.items ?? []),
  ];
  const nameCounts = new Map<string, number>();
  for (const item of teacherItems) {
    nameCounts.set(
      item.teacherName,
      (nameCounts.get(item.teacherName) ?? 0) + 1,
    );
  }
  const teacherRealName = [...nameCounts.entries()].sort(
    (a, b) => b[1] - a[1],
  )[0]?.[0];

  const taughtClassNames = isTeacher
    ? Array.from(new Set(teacherItems.map((c) => c.className)))
    : [];

  const displayName = isTeacher
    ? teacherRealName || identity?.title || "体育教师"
    : isParent
      ? children[0]
        ? `${children[0].studentName}家长`
        : identity?.title || "学生家长"
      : identity?.title && identity.title !== "学生"
        ? identity.title
        : "学生本人";

  const avatarChar = displayName.slice(0, 1) || "智";

  return (
    <MobileShell title="我的" identityType={identity?.type} unread={unread}>
      <main className="profile-page">
        <section className="profile-card" aria-label="当前身份">
          <div className="profile-card-left">
            <div className={avatarClass} aria-hidden="true">
              {avatarChar}
            </div>
            <div className="profile-head-main">
              <p className="profile-name">{displayName}</p>
              <p className="profile-sub">{roleLine}</p>
              <p className="profile-desc">
                {isTeacher
                  ? taughtClassNames.length > 0
                    ? `任教：${taughtClassNames.join("、")}`
                    : (identity?.orgName ??
                      "支持课堂群控、连麦 PK 与公用跳绳管理")
                  : isParent
                    ? `${identity?.orgName ?? ""} · 支持多孩跨校切换`.replace(
                        /^ · /,
                        "",
                      )
                    : `${identity?.orgName ?? ""} · 个人自购跳绳与打卡记录`.replace(
                        /^ · /,
                        "",
                      )}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="profile-switch-pill"
            onPress={() => setSheetOpen(true)}
          >
            切换身份
          </Button>
        </section>

        <CellGroup>
          {isTeacher ? (
            <Cell
              title="学校公用跳绳台账"
              description={
                poolList.length > 0
                  ? `已配对 ${poolList.length} 根 · ${lowCnt} 根低电 · ${faultCnt} 根异常`
                  : "查看本校公用跳绳电量与借还状态"
              }
              onPress={() => void navigate("/classroom?sub=devices")}
            />
          ) : null}

          {isParent ? (
            <>
              <Cell
                title={`我的孩子（${children.length} 位）`}
                description={
                  children.length > 0
                    ? children.map((c) => c.studentName).join("、")
                    : "绑定孩子后查看跳绳进度与记录"
                }
                value={<span className="profile-bind-action">+ 绑定孩子</span>}
                onPress={() => setSubView("bindChild")}
              />
              <Cell
                title="孩子自购跳绳"
                description="点击代孩子绑定"
                onPress={() => setSubView("childRopes")}
              />
            </>
          ) : null}

          {isStudent ? (
            <>
              <Cell
                title="我的自购跳绳"
                description={
                  myRope
                    ? `${myRope.deviceSn}${myRope.battery != null ? ` · 电量 ${myRope.battery}%` : ""}`
                    : "未绑定自购跳绳，点击管理"
                }
                onPress={() => setSubView("myRopes")}
              />
              <div className="profile-bind-code-row">
                <div>
                  <p className="profile-bind-code-title">
                    家长绑定码（7天有效）
                  </p>
                  <p className="profile-bind-code-sub">
                    供家长绑定账号查看跳绳记录
                  </p>
                </div>
                <div className="profile-bind-code-right">
                  <span className="profile-bind-code-val">
                    {bindCode.data?.code ?? "------"}
                  </span>
                  <Button
                    variant="ghost"
                    className="profile-bind-code-btn"
                    isDisabled={refreshCode.isPending}
                    onPress={() =>
                      void refreshCode
                        .mutateAsync()
                        .then(() =>
                          useApiEvents
                            .getState()
                            .notifySuccess("家长绑定码已刷新。", "操作成功"),
                        )
                    }
                  >
                    刷新
                  </Button>
                </div>
              </div>
            </>
          ) : null}

          <Cell
            title="切换组织 / 身份"
            description="支持教师、家长、学生多身份切换"
            onPress={() => setSheetOpen(true)}
          />
          <Cell
            title="修改登录密码"
            description="定期修改保障账号安全"
            onPress={() => setSubView("password")}
          />
        </CellGroup>

        <Button
          variant="ghost"
          className="profile-logout"
          isDisabled={logout.isPending}
          onPress={() => void doLogout()}
        >
          退出当前登录
        </Button>

        <IdentitySheet
          isOpen={sheetOpen}
          currentId={identity?.id}
          items={identities}
          onClose={() => setSheetOpen(false)}
          onSelect={(id) => void switchIdentity(id)}
        />
      </main>
    </MobileShell>
  );
}
