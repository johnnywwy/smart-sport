import { Navigate, Route, Routes } from "react-router";
import { ForbiddenPage } from "../../pages/forbidden/ForbiddenPage";
import { HomePage } from "../../pages/home/HomePage";
import { ParentGradesPage } from "../../pages/home/ParentGradesPage";
import { IdentitySelectPage } from "../../pages/identity-select/IdentitySelectPage";
import { LoginPage } from "../../pages/login/LoginPage";
import { MessagesPage } from "../../pages/messages/MessagesPage";
import { NotFoundPage } from "../../pages/not-found/NotFoundPage";
import { ProfilePage } from "../../pages/profile/ProfilePage";
import { UpgradeBrowserPage } from "../../pages/upgrade-browser/UpgradeBrowserPage";

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/identity-select" element={<IdentitySelectPage />} />
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/grades" element={<ParentGradesPage />} />
      <Route path="/" element={<HomePage />} />
      <Route path="/upgrade-browser" element={<UpgradeBrowserPage />} />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
