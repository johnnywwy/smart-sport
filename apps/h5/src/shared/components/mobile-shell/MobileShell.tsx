import { Button } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { selectMobileIdentity } from "../../auth/mobile-auth-requests";
import { useMobileIdentities } from "../../hooks/mobile/use-mobile-identities";
import { useSession } from "../../stores/session";
import { IdentitySheet } from "../identity-sheet/IdentitySheet";
import { NavBar } from "../nav-bar/NavBar";
import { TabBar, type TabBarItem } from "../tab-bar/TabBar";
import "./MobileShell.css";

function tabIcon(kind: string): ReactNode {
  switch (kind) {
    case "home":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25"
          />
        </svg>
      );
    case "classroom":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z"
          />
        </svg>
      );
    case "sports":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
          />
        </svg>
      );
    case "grades":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
          />
        </svg>
      );
    case "classes":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
          />
        </svg>
      );
    case "messages":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
          />
        </svg>
      );
    default:
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M17.982 18.725A7.488 7.488 0 0012 15.75a7.488 7.488 0 00-5.982 2.975m11.963 0a9 9 0 10-11.963 0m11.963 0A8.966 8.966 0 0112 21a8.966 8.966 0 01-5.982-2.275M15 9.75a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
      );
  }
}

/** 1:1 对齐设计稿方案 B（智能跳绳定稿）4-Tab 底部导航。 */
function tabsFor(type: string | undefined, unread: number): TabBarItem[] {
  const tabs: TabBarItem[] = [
    { id: "home", label: "首页", icon: tabIcon("home") },
  ];
  if (type === "student") {
    tabs.push({ id: "sports", label: "跳绳", icon: tabIcon("sports") });
    tabs.push({ id: "grades", label: "记录", icon: tabIcon("grades") });
  }
  if (type === "teacher") {
    tabs.push({ id: "classroom", label: "课堂", icon: tabIcon("classroom") });
    tabs.push({ id: "classes", label: "班级", icon: tabIcon("classes") });
  }
  if (type === "parent") {
    tabs.push({ id: "grades", label: "记录", icon: tabIcon("grades") });
    tabs.push({
      id: "messages",
      label: "消息",
      icon: tabIcon("messages"),
      ...(unread > 0 ? { badge: unread } : {}),
    });
  }
  tabs.push({ id: "profile", label: "我的", icon: tabIcon("profile") });
  return tabs;
}

/**
 * 移动端骨架（1:1 还原设计稿方案 B）：
 * - 一级页：左身份切换胶囊 + 右薄荷绿学校标签 + 底部 4-Tab 悬浮全胶囊导航；
 * - 二级子页（传 onBack 时）：顶栏切换为 `‹ 返回 | 子页标题` 且隐藏底部 TabBar。
 */
export function MobileShell({
  title,
  identityType,
  unread = 0,
  onBack,
  children,
}: {
  title: string;
  identityType?: string | undefined;
  unread?: number;
  onBack?: (() => void) | undefined;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const identity = useSession((s) => s.currentIdentity);
  const identitiesQuery = useMobileIdentities();
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeId = useMemo(() => {
    if (pathname.startsWith("/profile")) return "profile";
    if (pathname.startsWith("/messages")) return "messages";
    if (pathname.startsWith("/classroom")) return "classroom";
    if (pathname.startsWith("/classes")) return "classes";
    if (pathname.startsWith("/sports")) return "sports";
    if (pathname.startsWith("/grades")) return "grades";
    if (pathname.startsWith("/student-scores")) return "grades";
    return "home";
  }, [pathname]);

  const tabs = tabsFor(identityType, unread);
  const go = (id: string) => {
    void navigate(
      id === "home"
        ? "/"
        : id === "classroom"
          ? "/classroom"
          : id === "classes"
            ? "/classes"
            : id === "sports"
              ? "/sports"
              : id === "grades"
                ? identityType === "parent"
                  ? "/grades"
                  : "/student-scores"
                : id === "messages"
                  ? "/messages"
                  : id === "profile"
                    ? "/profile"
                    : "/",
      { replace: true },
    );
  };

  const allIdentities =
    identitiesQuery.data?.groups.flatMap((g) => g.items) ?? [];

  const dotClass =
    identity?.type === "student"
      ? "mobile-shell-id-dot mobile-shell-id-dot--student"
      : identity?.type === "parent"
        ? "mobile-shell-id-dot mobile-shell-id-dot--parent"
        : "mobile-shell-id-dot";

  const identityPillText = identity
    ? [identity.typeName, identity.departmentName || identity.title]
        .filter(Boolean)
        .join(" · ")
    : title;

  return (
    <div className="mobile-shell">
      {onBack ? (
        <header className="mobile-shell-topbar">
          <Button
            variant="ghost"
            className="mobile-shell-sub-back"
            onPress={onBack}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 19.5L8.25 12l7.5-7.5"
              />
            </svg>
            <span>返回</span>
          </Button>
          <h1 className="mobile-shell-sub-title">{title}</h1>
          <span className="mobile-shell-sub-spacer" aria-hidden="true" />
        </header>
      ) : identity ? (
        <header className="mobile-shell-topbar">
          <Button
            variant="ghost"
            className="mobile-shell-id-pill"
            onPress={() => setSheetOpen(true)}
          >
            <span className={dotClass} aria-hidden="true" />
            <span className="mobile-shell-id-label">{identityPillText}</span>
            <span className="mobile-shell-id-caret" aria-hidden="true">
              ▾
            </span>
          </Button>
          <span className="mobile-shell-school-chip" title={identity.orgName}>
            {identity.orgName}
          </span>
        </header>
      ) : (
        <NavBar title={title} />
      )}

      <div
        className={
          onBack
            ? "mobile-shell-body mobile-shell-body--sub"
            : "mobile-shell-body"
        }
      >
        {children}
      </div>

      {!onBack ? (
        <TabBar items={tabs} activeId={activeId} onSelect={go} />
      ) : null}

      <IdentitySheet
        isOpen={sheetOpen}
        currentId={identity?.id}
        items={allIdentities}
        onClose={() => setSheetOpen(false)}
        onSelect={(id) => {
          void (async () => {
            await selectMobileIdentity(id);
            queryClient.clear();
            setSheetOpen(false);
            void navigate("/", { replace: true });
          })();
        }}
      />
    </div>
  );
}
