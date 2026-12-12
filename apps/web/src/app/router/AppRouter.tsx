import { Navigate, Route, Routes } from "react-router";
import { AdminLayout } from "../../layouts/admin-layout/AdminLayout";
import { ChangePasswordPage } from "../../pages/change-password/ChangePasswordPage";
import { ForbiddenPage } from "../../pages/forbidden/ForbiddenPage";
import { LoginPage } from "../../pages/login/LoginPage";
import { ModulesPage } from "../../pages/modules/ModulesPage";
import { NotFoundPage } from "../../pages/not-found/NotFoundPage";
import { ResetPasswordPage } from "../../pages/reset-password/ResetPasswordPage";
import { ScreenPage } from "../../pages/screen/ScreenPage";
import { SelectOrgPage } from "../../pages/select-org/SelectOrgPage";
import { UpgradeBrowserPage } from "../../pages/upgrade-browser/UpgradeBrowserPage";
import { WorkbenchPage } from "../../pages/workbench/WorkbenchPage";

export function AppRouter() {
  return (
    <Routes>
      {/* 免登投屏大屏（T-237）：不套后台布局、无登录守卫，一体机直接打开。 */}
      <Route path="/screen" element={<ScreenPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route path="/select-org" element={<SelectOrgPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/portal" element={<Navigate to="/modules" replace />} />
      <Route path="/modules" element={<ModulesPage />} />
      <Route path="/m/:moduleCode/*" element={<WorkbenchPage />} />
      {/* 旧应用入口与预览工作区已下线（R-08）：历史深链统一回模块首页，不再渲染旧门户。 */}
      <Route
        path="/app/:appCode/*"
        element={<Navigate to="/modules" replace />}
      />
      <Route
        path="/preview/workspace"
        element={<Navigate to="/modules" replace />}
      />
      <Route path="/upgrade-browser" element={<UpgradeBrowserPage />} />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route element={<AdminLayout />}>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
