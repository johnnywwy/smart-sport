import { Navigate, Route, Routes } from "react-router";
import { ForbiddenPage } from "../../pages/forbidden/ForbiddenPage";
import { HomePage } from "../../pages/home/HomePage";
import { LoginPage } from "../../pages/login/LoginPage";
import { NotFoundPage } from "../../pages/not-found/NotFoundPage";
import { UpgradeBrowserPage } from "../../pages/upgrade-browser/UpgradeBrowserPage";

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<HomePage />} />
      <Route path="/upgrade-browser" element={<UpgradeBrowserPage />} />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
