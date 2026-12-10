import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  flattenMobileMenus,
  type MobileMenuItem,
  useMobileMenus,
} from "../../hooks/mobile/use-mobile-menus";
import { NavBar } from "../nav-bar/NavBar";
import { TabBar, type TabBarItem } from "../tab-bar/TabBar";
import "./MobileShell.css";

/** 内置兜底标签（spec 17 §4）：菜单接口不可用时使用，接口可用时以服务端为准。 */
function tabsFor(type: string | undefined, unread: number): TabBarItem[] {
  const tabs: TabBarItem[] = [{ id: "home", label: "首页" }];
  if (type === "student") {
    tabs.push({ id: "sports", label: "运动" });
    tabs.push({ id: "grades", label: "成绩" });
  }
  if (type === "teacher") tabs.push({ id: "classes", label: "班级" });
  if (type === "parent") {
    tabs.push({ id: "grades", label: "成绩" });
    tabs.push({
      id: "messages",
      label: "消息",
      ...(unread > 0 ? { badge: unread } : {}),
    });
  }
  tabs.push({ id: "profile", label: "我的" });
  return tabs;
}

/** 服务端移动菜单转标签项：path 形如 /h5/classes，路由内部用相对路径。 */
function tabsFromMenus(
  menus: readonly MobileMenuItem[],
  unread: number,
): TabBarItem[] {
  return menus.map((menu) => {
    const route = menu.path.replace(/^\/h5/, "") || "/";
    const isMessages = menu.key === "m-messages" || route === "/messages";
    return {
      id: menu.key,
      label: menu.name,
      ...(isMessages && unread > 0 ? { badge: unread } : {}),
    };
  });
}

function routeForMenuKey(key: string): string {
  switch (key) {
    case "m-home":
      return "/";
    case "m-sports":
      return "/sports";
    case "m-scores":
      return "/grades";
    case "m-teacher-classes":
      return "/classes";
    case "m-messages":
      return "/messages";
    case "m-profile":
      return "/profile";
    default:
      return "/";
  }
}

/**
 * 一级页面骨架（T-212）：标题栏 + 内容 + 底部标签栏。
 * 未选身份或过渡页不渲染标签栏，避免误触。
 */
export function MobileShell({
  title,
  identityType,
  unread = 0,
  children,
}: {
  title: string;
  identityType?: string | undefined;
  unread?: number;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const menusQuery = useMobileMenus();
  const activeId = useMemo(() => {
    if (pathname.startsWith("/profile")) return "profile";
    if (pathname.startsWith("/messages")) return "messages";
    if (pathname.startsWith("/classes")) return "classes";
    if (pathname.startsWith("/sports")) return "sports";
    if (pathname.startsWith("/grades")) return "grades";
    if (pathname.startsWith("/student-scores")) return "grades";
    return "home";
  }, [pathname]);
  const serverMenus = menusQuery.data;
  const serverTabs = serverMenus
    ? tabsFromMenus(flattenMobileMenus(serverMenus), unread)
    : [];
  const tabs = serverMenus ? serverTabs : tabsFor(identityType, unread);
  const usingServer = Boolean(serverMenus);
  const go = (id: string) => {
    if (usingServer) {
      void navigate(routeForMenuKey(id), { replace: true });
      return;
    }
    void navigate(
      id === "home"
        ? "/"
        : id === "classes"
          ? "/classes"
          : id === "sports"
            ? "/sports"
            : id === "grades"
              ? "/student-scores"
              : id === "messages"
                ? "/messages"
                : id === "profile"
                  ? "/profile"
                  : "/",
      { replace: true },
    );
  };
  const currentTabId = usingServer
    ? (serverTabs.find(
        (tab) =>
          routeForMenuKey(tab.id) === pathname ||
          (tab.id === "m-home" && pathname === "/"),
      )?.id ?? activeId)
    : activeId;
  return (
    <div className="mobile-shell">
      <NavBar title={title} />
      <div className="mobile-shell-body">{children}</div>
      <TabBar items={tabs} activeId={currentTabId} onSelect={go} />
    </div>
  );
}
