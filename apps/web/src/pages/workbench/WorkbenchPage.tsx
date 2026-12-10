import { moduleCodeSchema } from "@smart-sport/contracts";
import type { ComponentProps } from "react";
import { Navigate, useLocation, useParams } from "react-router";
import { SchoolsPage, SchoolWorkspacePage } from "../../apps/ops/schools";
import { DepartmentsPage } from "../../apps/organization/departments";
import { MembersWorkspace } from "../../apps/organization/members";
import { OrganizationRolesPage } from "../../apps/organization/roles";
import {
  ScopeVisibleCell,
  ScopeWorkspace,
} from "../../apps/organization/scopes";
import { PersonalProfilePage } from "../../apps/personal/profile/index";
import { AgentGrantOverviewPage } from "../../apps/platform/agent-grants";
import { OnboardingPage } from "../../apps/platform/onboarding";
import { OrganizationsPage } from "../../apps/platform/organizations";
import { SubscriptionsPage } from "../../apps/platform/subscriptions";
import { AccessorsPage } from "../../apps/school/accessors";
import { AgentGrantsPage } from "../../apps/school/agent-grants";
import { ClassesPage } from "../../apps/school/classes";
import { CollegesPage } from "../../apps/school/colleges";
import { SchoolProfilePage } from "../../apps/school/profiles";
import { RolloverPage } from "../../apps/school/rollover";
import { StudentsPage } from "../../apps/school/students";
import { TeachersPage } from "../../apps/school/teachers";
import { TeachingClassesPage } from "../../apps/school/teaching-classes";
import { TransfersPage } from "../../apps/school/transfers";
import { AcademicYearsPage } from "../../apps/system/academic";
import { AuditLogsPage } from "../../apps/system/audits";
import { DictionariesPage } from "../../apps/system/dicts";
import { FeatureTogglesPage } from "../../apps/system/feature-toggles";
import { MenusPage } from "../../apps/system/menus";
import { NumberRulesPage } from "../../apps/system/numbers";
import { OpsPage } from "../../apps/system/ops";
import { SystemParamsPage } from "../../apps/system/params";
import { PresetRolesPage } from "../../apps/system/preset-roles";
import { RegionsPage } from "../../apps/system/regions";
import { ModuleLayout } from "../../layouts/module-layout/ModuleLayout";
import { NavigationState } from "../../shared/components/navigation-state/NavigationState";
import { StatusPage } from "../../shared/components/status-page/StatusPage";
import { schoolMenuPermissions } from "../../shared/hooks/school-navigation";
import {
  useAvailableModules,
  useModuleMenus,
} from "../../shared/hooks/use-modules";
import { useSession } from "../../shared/stores/session";
import { PortalKpiGroup } from "../portal/components/portal-kpi-group/PortalKpiGroup";
import { RecentTodos } from "../portal/components/recent-todos/RecentTodos";
import { WelcomePanel } from "../portal/components/welcome-panel/WelcomePanel";
import { WorkbenchRecentVisits } from "./components/workbench-recent-visits/WorkbenchRecentVisits";
import "./WorkbenchPage.css";
export function WorkbenchPage() {
  const { moduleCode, "*": page } = useParams();
  const parsed = moduleCodeSchema.safeParse(moduleCode);
  const identity = useSession((state) => state.currentIdentity);
  const modules = useAvailableModules();
  const menus = useModuleMenus(parsed.success ? parsed.data : undefined);
  const { pathname } = useLocation();
  if (!identity) return <Navigate to="/login" replace />;
  if (modules.isPending || (parsed.success && menus.isPending))
    return <NavigationState state="loading" />;
  if (modules.isError || menus.isError)
    return (
      <NavigationState
        state="error"
        onRetry={() => {
          void modules.refetch();
          void menus.refetch();
        }}
      />
    );
  const module = modules.data.find((item) => item.code === moduleCode);
  if (!parsed.success || !module) return <Navigate to="/modules" replace />;
  if (!page) return <Navigate to={`/m/${module.code}/workbench`} replace />;
  const selected = menus.data
    ?.flatMap((group) => group.children)
    .find((menu) => `/m/${module.code}${menu.path}` === pathname);
  const home = page === "workbench";
  const schoolPermission =
    module.code === "base" && selected
      ? schoolMenuPermissions(selected.key)
      : [];
  const classesMenu = menus.data
    ?.flatMap((group) => group.children)
    .find((menu) => menu.key === "classes");
  const renderVisible: ComponentProps<
    typeof MembersWorkspace
  >["renderVisible"] = (row, onOpen) => (
    <ScopeVisibleCell
      identityId={identity.id}
      targetId={row.id}
      active={row.status === 1 && row.accountStatus === 1}
      onOpen={onOpen}
    />
  );
  const renderMemberScopes = (
    row: Parameters<ComponentProps<typeof MembersWorkspace>["renderScopes"]>[0],
  ) => (
    <ScopeWorkspace
      key={`${identity.id}:${row.id}`}
      identityId={identity.id}
      target={{ kind: "identity", id: row.id, name: row.realName }}
      active={row.status === 1 && row.accountStatus === 1}
    />
  );
  return (
    <ModuleLayout
      module={module}
      modules={modules.data}
      groups={menus.data ?? []}
      identity={identity}
      pageName={
        page === "profile"
          ? "个人中心"
          : home
            ? "工作台"
            : (selected?.name ?? "页面不存在")
      }
      contentPadding={
        selected?.key === "ops" ||
        selected?.key === "feature-toggle" ||
        selected?.key === "preset-roles" ||
        selected?.key === "academic" ||
        selected?.key === "onboarding" ||
        selected?.key === "organizations" ||
        selected?.key === "subscriptions" ||
        selected?.key === "grant" ||
        selected?.key === "number-rules" ||
        selected?.key === "dictionaries" ||
        selected?.key === "roles" ||
        selected?.key === "departments" ||
        selected?.key === "members" ||
        selected?.key === "schools" ||
        schoolPermission.length > 0
          ? "compact"
          : "default"
      }
    >
      {page === "profile" ? (
        <PersonalProfilePage key={identity.id} identityId={identity.id} />
      ) : home ? (
        <main className="workbench-page">
          <WelcomePanel identity={identity} />
          <PortalKpiGroup type={identity.type} module={module.code} />
          <div className="workbench-bottom-grid">
            <RecentTodos />
            <WorkbenchRecentVisits
              scope={`${identity.id}:${module.code}`}
              paths={(menus.data ?? []).flatMap((group) =>
                group.children.map((menu) => `/m/${module.code}${menu.path}`),
              )}
            />
          </div>
        </main>
      ) : selected?.key === "schools" &&
        module.code === "base" &&
        (identity.type === "company" || identity.type === "bureau") ? (
        <SchoolsPage
          key={identity.id}
          identity={identity}
          classesPath={classesMenu ? `/m/base${classesMenu.path}` : undefined}
          renderProfile={(school, onBack) => (
            <SchoolProfilePage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              regionName={school.regionName}
              platformManaged={false}
              onBack={onBack}
            />
          )}
        />
      ) : selected?.key === "schools" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <SchoolProfilePage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
          platformManaged
        />
      ) : selected?.key === "colleges" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <CollegesPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "colleges" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:colleges`}
          identityId={identity.id}
          name="院系专业"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <CollegesPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "classes" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <ClassesPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "classes" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:classes`}
          identityId={identity.id}
          name="班级管理"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <ClassesPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "teaching-class" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <TeachingClassesPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "teaching-class" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:teaching-class`}
          identityId={identity.id}
          name="教学班"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <TeachingClassesPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "students" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <StudentsPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "students" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:students`}
          identityId={identity.id}
          name="学生管理"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <StudentsPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "teachers" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <TeachersPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "teachers" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:teachers`}
          identityId={identity.id}
          name="教师管理"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <TeachersPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "rollover" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <RolloverPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "rollover" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:rollover`}
          identityId={identity.id}
          name="学年升级"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <RolloverPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "transfers" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <TransfersPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "transfers" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:transfers`}
          identityId={identity.id}
          name="转学管理"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <TransfersPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "agent-grants" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <AgentGrantsPage
          key={`${identity.id}:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "accessors" &&
        module.code === "base" &&
        (identity.type === "school" || identity.type === "teacher") ? (
        <AccessorsPage
          key={`${identity.id}:accessors:${identity.orgId}`}
          identityId={identity.id}
          schoolId={identity.orgId}
        />
      ) : selected?.key === "accessors" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:accessors`}
          identityId={identity.id}
          name="谁能访问本校数据"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <AccessorsPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : selected?.key === "agent-grants" && module.code === "base" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:agent-grants`}
          identityId={identity.id}
          name="代理商授权"
          permissions={schoolPermission}
          renderContent={(school, picker) => (
            <AgentGrantsPage
              key={`${identity.id}:${school.id}`}
              identityId={identity.id}
              schoolId={school.id}
              schoolPicker={picker}
            />
          )}
        />
      ) : schoolPermission.length > 0 && identity.type === "company" ? (
        <SchoolWorkspacePage
          key={`${identity.id}:${selected?.key}`}
          identityId={identity.id}
          name={selected?.name ?? "学校业务"}
          permissions={schoolPermission}
        />
      ) : selected?.key === "feature-toggle" &&
        module.code === "platform-admin" ? (
        <FeatureTogglesPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "ops" && module.code === "platform-admin" ? (
        <OpsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "audits" ? (
        <AuditLogsPage
          key={`${identity.id}:${module.code}`}
          identityId={identity.id}
          scope={module.code === "platform-admin" ? "platform" : "organization"}
        />
      ) : selected?.key === "onboarding" && module.code === "platform-admin" ? (
        <OnboardingPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "organizations" &&
        module.code === "platform-admin" ? (
        <OrganizationsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "subscriptions" &&
        module.code === "platform-admin" ? (
        <SubscriptionsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "grant" && module.code === "platform-admin" ? (
        <AgentGrantOverviewPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "academic" && module.code === "platform-admin" ? (
        <AcademicYearsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "dictionaries" &&
        module.code === "platform-admin" ? (
        <DictionariesPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "menus" && module.code === "platform-admin" ? (
        <MenusPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "regions" && module.code === "platform-admin" ? (
        <RegionsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "parameters" && module.code === "platform-admin" ? (
        <SystemParamsPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "number-rules" &&
        module.code === "platform-admin" ? (
        <NumberRulesPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "preset-roles" &&
        module.code === "platform-admin" ? (
        <PresetRolesPage key={identity.id} identityId={identity.id} />
      ) : selected?.key === "departments" && module.code === "base" ? (
        <DepartmentsPage
          key={identity.id}
          identity={identity}
          renderScopes={(row) => (
            <ScopeWorkspace
              key={`${identity.id}:${row.id}`}
              identityId={identity.id}
              target={{ kind: "department", ...row }}
            />
          )}
          renderMembers={({ departmentId, departmentName }) => (
            <MembersWorkspace
              key={`${identity.id}:${departmentId ?? "root"}`}
              identity={identity}
              renderScopes={renderMemberScopes}
              renderVisible={renderVisible}
              {...(departmentId ? { departmentId } : {})}
              departmentName={departmentName}
            />
          )}
        />
      ) : selected?.key === "members" && module.code === "base" ? (
        <MembersWorkspace
          key={identity.id}
          identity={identity}
          renderScopes={renderMemberScopes}
          renderVisible={renderVisible}
        />
      ) : selected?.key === "roles" && module.code === "base" ? (
        <OrganizationRolesPage key={identity.id} identity={identity} />
      ) : selected ? (
        <StatusPage
          kind="unavailable"
          title={selected.name}
          description="此功能暂未开放。"
        />
      ) : (
        <StatusPage kind="forbidden" />
      )}
    </ModuleLayout>
  );
}
