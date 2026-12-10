import { Navigate, Route, Routes } from "react-router";
import { AdminLayout } from "../../layouts/admin-layout/AdminLayout";
import { AppEntryPage } from "../../pages/app-entry/AppEntryPage";
import { ChangePasswordPage } from "../../pages/change-password/ChangePasswordPage";
import { ForbiddenPage } from "../../pages/forbidden/ForbiddenPage";
import { LoginPage } from "../../pages/login/LoginPage";
import { ModulesPage } from "../../pages/modules/ModulesPage";
import { NotFoundPage } from "../../pages/not-found/NotFoundPage";
import { ResetPasswordPage } from "../../pages/reset-password/ResetPasswordPage";
import { SelectOrgPage } from "../../pages/select-org/SelectOrgPage";
import { UpgradeBrowserPage } from "../../pages/upgrade-browser/UpgradeBrowserPage";
import { WorkbenchPage } from "../../pages/workbench/WorkbenchPage";
import { WorkspacePage } from "../../pages/workspace/WorkspacePage";

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route path="/select-org" element={<SelectOrgPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/portal" element={<Navigate to="/modules" replace />} />
      <Route path="/modules" element={<ModulesPage />} />
      <Route path="/m/:moduleCode/*" element={<WorkbenchPage />} />
      <Route path="/app/:appCode/*" element={<AppEntryPage />} />
      <Route path="/upgrade-browser" element={<UpgradeBrowserPage />} />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route element={<AdminLayout />}>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/preview/workspace" element={<WorkspacePage />} />
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
