import { moduleCodeSchema } from "@smart-sport/contracts";
import { type ComponentProps, type ReactNode, useRef } from "react";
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
import {
  RopeCompetitionsPage,
  RopeDevicesPage,
  RopeOverviewPage,
  RopeSessionsPage,
} from "../../apps/school/rope";
import { ScoresPage } from "../../apps/school/scores";
import { SportsPage } from "../../apps/school/sports";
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
import { useWorkspaceTabs } from "../../shared/stores/workspace-tabs";
import { PortalKpiGroup } from "./components/portal-kpi-group/PortalKpiGroup";
import { RecentTodos } from "./components/recent-todos/RecentTodos";
import { WelcomePanel } from "./components/welcome-panel/WelcomePanel";
import { WorkbenchRecentVisits } from "./components/workbench-recent-visits/WorkbenchRecentVisits";
import "./WorkbenchPage.css";
export function WorkbenchPage() {
  const { moduleCode, "*": page } = useParams();
  const parsed = moduleCodeSchema.safeParse(moduleCode);
  const identity = useSession((state) => state.currentIdentity);
  const modules = useAvailableModules();
  const menus = useModuleMenus(parsed.success ? parsed.data : undefined);
  const { pathname } = useLocation();
  const generation = useSession((state) => state.generation);
  const visitedRef = useRef<Set<string>>(new Set());
  const cacheScopeRef = useRef<string>("");
  const tabScope =
    identity && parsed.success ? `${identity.id}:${parsed.data}` : "";
  const storedTabs = useWorkspaceTabs((state) =>
    tabScope ? state.tabs[tabScope] : undefined,
  );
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
  const scope = `${identity.id}:${module.code}`;
  const homePath = `/m/${module.code}/workbench`;
  const menuPaths = (menus.data ?? []).flatMap((group) =>
    group.children.map((menu) => `/m/${module.code}${menu.path}`),
  );
  const cacheable = (path: string) =>
    path === homePath ||
    path === `/m/${module.code}/profile` ||
    menuPaths.includes(path);
  const cacheKey = `${scope}:${generation}`;
  if (cacheScopeRef.current !== cacheKey) {
    cacheScopeRef.current = cacheKey;
    visitedRef.current = new Set();
  }
  if (cacheable(pathname)) visitedRef.current.add(pathname);
  const visiblePaths = (storedTabs ?? [])
    .map((tab) => tab.path)
    .filter((path) => cacheable(path));
  const cachedPaths = [...visitedRef.current].filter(
    (path) =>
      path === pathname || path === homePath || visiblePaths.includes(path),
  );
  for (const path of [...visitedRef.current]) {
    if (!cachedPaths.includes(path)) visitedRef.current.delete(path);
  }
  const allMenus = (menus.data ?? []).flatMap((group) => group.children);
  const renderForPath = (path: string): ReactNode => {
    const routeSelected = allMenus.find(
      (menu) => `/m/${module.code}${menu.path}` === path,
    );
    const routeHome = path === homePath;
    const routeSchoolPermission =
      module.code === "base" && routeSelected
        ? schoolMenuPermissions(routeSelected.key)
        : [];
    const ropeSchoolPermission = (
      item: typeof routeSelected,
    ): ReturnType<typeof schoolMenuPermissions> =>
      item ? schoolMenuPermissions(item.key) : [];
    return path === `/m/${module.code}/profile` ? (
      <PersonalProfilePage key={identity.id} identityId={identity.id} />
    ) : routeHome &&
      module.code === "rope" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <RopeOverviewPage
        key={`${identity.id}:${identity.orgId}:rope-overview`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeHome && module.code === "rope" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:rope-overview`}
        identityId={identity.id}
        name="跳绳数据看板"
        permissions={["rope:device:view", "rope:session:view"]}
        renderContent={(school) => (
          <RopeOverviewPage
            key={`${identity.id}:${school.id}:rope-overview`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeHome ? (
      <main className="workbench-page">
        <WelcomePanel identity={identity} />
        <PortalKpiGroup identityId={identity.id} module={module.code} />
        <div className="workbench-bottom-grid">
          <RecentTodos identityId={identity.id} />
          <WorkbenchRecentVisits
            scope={`${identity.id}:${module.code}`}
            paths={(menus.data ?? []).flatMap((group) =>
              group.children.map((menu) => `/m/${module.code}${menu.path}`),
            )}
          />
        </div>
      </main>
    ) : routeSelected?.key === "schools" &&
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
    ) : routeSelected?.key === "schools" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <SchoolProfilePage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
        platformManaged
      />
    ) : routeSelected?.key === "colleges" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <CollegesPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "colleges" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:colleges`}
        identityId={identity.id}
        name="院系专业"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <CollegesPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "classes" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <ClassesPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "classes" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:classes`}
        identityId={identity.id}
        name="班级管理"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <ClassesPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "teaching-class" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <TeachingClassesPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "teaching-class" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:teaching-class`}
        identityId={identity.id}
        name="教学班"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <TeachingClassesPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "students" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <StudentsPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "students" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:students`}
        identityId={identity.id}
        name="学生管理"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <StudentsPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "teachers" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <TeachersPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "teachers" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:teachers`}
        identityId={identity.id}
        name="教师管理"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <TeachersPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "sports" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <SportsPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "sports" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:sports`}
        identityId={identity.id}
        name="运动任务"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <SportsPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "scores" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <ScoresPage
        key={`${identity.id}:${identity.orgId}:scores`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "scores" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:scores`}
        identityId={identity.id}
        name="成绩管理"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <ScoresPage
            key={`${identity.id}:${school.id}:scores`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "rope-device" &&
      module.code === "rope" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <RopeDevicesPage
        key={`${identity.id}:${identity.orgId}:rope-devices`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "rope-device" && module.code === "rope" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:rope-devices`}
        identityId={identity.id}
        name="跳绳设备台账"
        permissions={ropeSchoolPermission(routeSelected)}
        renderContent={(school) => (
          <RopeDevicesPage
            key={`${identity.id}:${school.id}:rope-devices`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "rope-session" &&
      module.code === "rope" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <RopeSessionsPage
        key={`${identity.id}:${identity.orgId}:rope-sessions`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "rope-session" && module.code === "rope" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:rope-sessions`}
        identityId={identity.id}
        name="跳绳场次"
        permissions={ropeSchoolPermission(routeSelected)}
        renderContent={(school) => (
          <RopeSessionsPage
            key={`${identity.id}:${school.id}:rope-sessions`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "rope-competition" &&
      module.code === "rope" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <RopeCompetitionsPage
        key={`${identity.id}:${identity.orgId}:rope-competitions`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "rope-competition" && module.code === "rope" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:rope-competitions`}
        identityId={identity.id}
        name="跳绳 PK 战报"
        permissions={ropeSchoolPermission(routeSelected)}
        renderContent={(school) => (
          <RopeCompetitionsPage
            key={`${identity.id}:${school.id}:rope-competitions`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "rollover" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <RolloverPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "rollover" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:rollover`}
        identityId={identity.id}
        name="学年升级"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <RolloverPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "transfers" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <TransfersPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "transfers" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:transfers`}
        identityId={identity.id}
        name="转学管理"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <TransfersPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "agent-grants" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <AgentGrantsPage
        key={`${identity.id}:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "accessors" &&
      module.code === "base" &&
      (identity.type === "school" || identity.type === "teacher") ? (
      <AccessorsPage
        key={`${identity.id}:accessors:${identity.orgId}`}
        identityId={identity.id}
        schoolId={identity.orgId}
      />
    ) : routeSelected?.key === "accessors" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:accessors`}
        identityId={identity.id}
        name="谁能访问本校数据"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <AccessorsPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSelected?.key === "agent-grants" && module.code === "base" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:agent-grants`}
        identityId={identity.id}
        name="代理商授权"
        permissions={routeSchoolPermission}
        renderContent={(school) => (
          <AgentGrantsPage
            key={`${identity.id}:${school.id}`}
            identityId={identity.id}
            schoolId={school.id}
          />
        )}
      />
    ) : routeSchoolPermission.length > 0 && identity.type === "company" ? (
      <SchoolWorkspacePage
        key={`${identity.id}:${routeSelected?.key}`}
        identityId={identity.id}
        name={routeSelected?.name ?? "学校业务"}
        permissions={routeSchoolPermission}
      />
    ) : routeSelected?.key === "feature-toggle" &&
      module.code === "platform-admin" ? (
      <FeatureTogglesPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "ops" && module.code === "platform-admin" ? (
      <OpsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "audits" ? (
      <AuditLogsPage
        key={`${identity.id}:${module.code}`}
        identityId={identity.id}
        scope={module.code === "platform-admin" ? "platform" : "organization"}
      />
    ) : routeSelected?.key === "onboarding" &&
      module.code === "platform-admin" ? (
      <OnboardingPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "organizations" &&
      module.code === "platform-admin" ? (
      <OrganizationsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "subscriptions" &&
      module.code === "platform-admin" ? (
      <SubscriptionsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "grant" && module.code === "platform-admin" ? (
      <AgentGrantOverviewPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "academic" &&
      module.code === "platform-admin" ? (
      <AcademicYearsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "dictionaries" &&
      module.code === "platform-admin" ? (
      <DictionariesPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "menus" && module.code === "platform-admin" ? (
      <MenusPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "regions" && module.code === "platform-admin" ? (
      <RegionsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "parameters" &&
      module.code === "platform-admin" ? (
      <SystemParamsPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "number-rules" &&
      module.code === "platform-admin" ? (
      <NumberRulesPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "preset-roles" &&
      module.code === "platform-admin" ? (
      <PresetRolesPage key={identity.id} identityId={identity.id} />
    ) : routeSelected?.key === "departments" && module.code === "base" ? (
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
    ) : routeSelected?.key === "members" && module.code === "base" ? (
      <MembersWorkspace
        key={identity.id}
        identity={identity}
        renderScopes={renderMemberScopes}
        renderVisible={renderVisible}
      />
    ) : routeSelected?.key === "roles" && module.code === "base" ? (
      <OrganizationRolesPage key={identity.id} identity={identity} />
    ) : routeSelected ? (
      <StatusPage
        kind="unavailable"
        title={routeSelected.name}
        description="此功能暂未开放。"
      />
    ) : (
      <StatusPage kind="forbidden" />
    );
  };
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
      {cachedPaths.map((path) => (
        <div
          key={path}
          className="workbench-keepalive-page"
          hidden={path !== pathname}
          aria-hidden={path !== pathname ? true : undefined}
          inert={path !== pathname ? true : undefined}
        >
          {renderForPath(path)}
        </div>
      ))}
      {!cacheable(pathname) ? renderForPath(pathname) : null}
    </ModuleLayout>
  );
}
