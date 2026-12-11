import { AppLayout } from "@heroui-pro/react/app-layout";
import { Outlet, useNavigate } from "react-router";
import { usePreferences } from "../../shared/stores/preferences";
import { AppHeader } from "./components/app-header/AppHeader";

/** 状态页外壳（403/404）：保留统一顶栏与主题，不再挂预览专用侧栏。 */
export function AdminLayout() {
  const { dark, sidebarOpen, toggleTheme, setSidebarOpen } = usePreferences();
  const navigate = useNavigate();
  return (
    <AppLayout
      navigate={navigate}
      sidebarOpen={sidebarOpen}
      onSidebarOpenChange={setSidebarOpen}
      sidebar={null}
      navbar={<AppHeader dark={dark} onToggleTheme={toggleTheme} />}
    >
      <Outlet />
    </AppLayout>
  );
}
