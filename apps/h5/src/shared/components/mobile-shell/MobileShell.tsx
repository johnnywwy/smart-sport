import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import { NavBar } from "../nav-bar/NavBar";
import { TabBar, type TabBarItem } from "../tab-bar/TabBar";
import "./MobileShell.css";

/** 按身份给标签项（spec 17 §4）：家长第二项为消息，学生与教师不同。 */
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
  const activeId = useMemo(() => {
    if (pathname.startsWith("/profile")) return "profile";
    if (pathname.startsWith("/messages")) return "messages";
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
  return (
    <div className="mobile-shell">
      <NavBar title={title} />
      <div className="mobile-shell-body">{children}</div>
      <TabBar items={tabs} activeId={activeId} onSelect={go} />
    </div>
  );
}
