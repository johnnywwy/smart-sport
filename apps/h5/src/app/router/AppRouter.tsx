import { Navigate, Route, Routes } from "react-router";
import { ForbiddenPage } from "../../pages/forbidden/ForbiddenPage";
import { HomePage } from "../../pages/home/HomePage";
import { ParentGradesPage } from "../../pages/home/ParentGradesPage";
import { IdentitySelectPage } from "../../pages/identity-select/IdentitySelectPage";
import { LoginPage } from "../../pages/login/LoginPage";
import { MessagesPage } from "../../pages/messages/MessagesPage";
import { NotFoundPage } from "../../pages/not-found/NotFoundPage";
import { ProfilePage } from "../../pages/profile/ProfilePage";
import {
  StudentHomePage,
  StudentScoresPage,
  StudentSportsPage,
} from "../../pages/student/StudentPages";
import { TeacherClassesPage } from "../../pages/teacher/TeacherClassesPage";
import { TeacherClassroomPage } from "../../pages/teacher/TeacherClassroomPage";
import {
  TeacherAlertsPage,
  TeacherTodosPage,
} from "../../pages/teacher/TeacherSubPages";
import { UpgradeBrowserPage } from "../../pages/upgrade-browser/UpgradeBrowserPage";

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/identity-select" element={<IdentitySelectPage />} />
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/grades" element={<ParentGradesPage />} />
      <Route path="/classroom" element={<TeacherClassroomPage />} />
      <Route path="/classes" element={<TeacherClassesPage />} />
      <Route path="/todos" element={<TeacherTodosPage />} />
      <Route path="/alerts" element={<TeacherAlertsPage />} />
      <Route path="/sports" element={<StudentSportsPage />} />
      <Route path="/student-home" element={<StudentHomePage />} />
      <Route path="/student-scores" element={<StudentScoresPage />} />
      <Route path="/" element={<HomePage />} />
      <Route path="/upgrade-browser" element={<UpgradeBrowserPage />} />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
