import { migrateOutbox } from "../../src/database/migrate-outbox.js";
import { DataSourceRegistry } from "../../src/database/registry.js";
import {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "../../src/infra/tenant/index.js";
import { outboxProviders } from "../../src/modules/foundation/outbox/index.js";
import {
  FeatureTogglePolicy,
  FeatureTogglesController,
  FeatureTogglesRepository,
  FeatureTogglesService,
} from "../../src/modules/platform/feature-toggles/index.js";
import {
  OnboardingAdministratorService,
  OnboardingCompletionService,
  OnboardingController,
  OnboardingRepository,
  OnboardingResourceGuard,
  OnboardingService,
  OnboardingSubmissionService,
} from "../../src/modules/platform/onboarding/index.js";
import {
  OpsController,
  OpsRepository,
  OpsService,
} from "../../src/modules/platform/ops/index.js";
import {
  SchoolAppsController,
  SubscriptionLifecycleService,
  SubscriptionRequestsRepository,
  SubscriptionRequestsService,
  SubscriptionStateService,
  SubscriptionsController,
  SubscriptionsService,
} from "../../src/modules/platform/subscription/index.js";
import {
  TenantsController,
  TenantsExecutionService,
  TenantsRepository,
  TenantsService,
} from "../../src/modules/platform/tenants/index.js";
import {
  SchoolDataScopeRepository,
  SchoolDataScopeService,
} from "../../src/modules/school/data-scope/index.js";
import { POSTGRES_IMAGE } from "./postgres-image.js";
import { seedSchoolService } from "./school-service.js";
import "reflect-metadata";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import type { Type } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  type RoleDetail,
  roleDetailSchema,
  roleListSchema,
  type SaveRoleGrants,
  successResponseSchema,
} from "@smart-sport/contracts";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/node-postgres";
import { ClsModule, ClsService } from "nestjs-cls";
import pg from "pg";
import { v7 } from "uuid";
import { expect } from "vitest";
import {
  ApiExceptionFilter,
  ApiResponseInterceptor,
} from "../../src/api-response.js";
import {
  SCHOOL_ACCESS_POLICY,
  SchoolAccessGuard,
} from "../../src/core/school-access.guard.js";
import { migratePublic } from "../../src/database/migrate.js";
import { DRIZZLE } from "../../src/database/registry.js";
import { IdempotencyInterceptor } from "../../src/idempotency.js";
import { AccessTokenSigner } from "../../src/infra/auth/access-token-signer.js";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { PasswordHasher } from "../../src/infra/crypto/password-hasher.js";
import { ObjectStorage } from "../../src/infra/storage/object-storage.js";
import {
  ClientErrorsController,
  ClientErrorsRepository,
  ClientErrorsService,
} from "../../src/modules/foundation/client-errors/index.js";
import {
  ExportsController,
  ExportsExecutionService,
  ExportsRepository,
  ExportsService,
} from "../../src/modules/foundation/exports/index.js";
import {
  FileAccessService,
  FileBoundaryGuard,
  FilesController,
  FilesExpiryService,
  FilesRepository,
  FilesService,
  PlatformFilesController,
  SchoolFilesController,
} from "../../src/modules/foundation/files/index.js";
import {
  ImportsController,
  ImportsExecutionService,
  ImportsRepository,
  ImportsService,
  ImportsUndoExecutionService,
  ImportsUndoService,
  ImportUndoApplier,
} from "../../src/modules/foundation/imports/index.js";
import {
  NotificationsController,
  NotificationsRepository,
  NotificationsService,
} from "../../src/modules/foundation/notifications/index.js";
import {
  NumberRulesController,
  NumberRulesService,
  NumbersRepository,
  NumbersService,
} from "../../src/modules/foundation/numbers/index.js";
import {
  TaskExecutionService,
  TasksController,
  TasksRepository,
  TasksService,
} from "../../src/modules/foundation/tasks/index.js";
import {
  TodosController,
  TodosRepository,
  TodosService,
} from "../../src/modules/foundation/todos/index.js";
import {
  AcademicController,
  AcademicRepository,
  AcademicService,
} from "../../src/modules/platform/academic/index.js";
import { AgentGrantOverviewExportController } from "../../src/modules/platform/agent-grant-overview/agent-grant-overview-export.controller.js";
import {
  AgentGrantOverviewController,
  AgentGrantOverviewRepository,
  AgentGrantOverviewService,
} from "../../src/modules/platform/agent-grant-overview/index.js";
import {
  AuditQueryController,
  AuditQueryRepository,
  AuditQueryService,
} from "../../src/modules/platform/audit/index.js";
import { AuthController } from "../../src/modules/platform/auth/auth.controller.js";
import { AuthRepository } from "../../src/modules/platform/auth/auth.repository.js";
import { EmailCodeStore } from "../../src/modules/platform/auth/email-code.store.js";
import { AuthService } from "../../src/modules/platform/auth/index.js";
import { syncCatalog } from "../../src/modules/platform/catalog/catalog-sync.js";
import {
  DepartmentOrganizationGuard,
  DepartmentPresetsService,
  DepartmentScopesController,
  DepartmentScopesRepository,
  DepartmentScopesService,
  DepartmentStatisticsRepository,
  DepartmentsController,
  DepartmentsRepository,
  DepartmentsService,
  ScopeOptionsController,
} from "../../src/modules/platform/departments/index.js";
import {
  DictsController,
  DictsRepository,
  DictsService,
} from "../../src/modules/platform/dicts/index.js";
import {
  IdentitiesController,
  IdentitiesRepository,
  IdentitiesService,
} from "../../src/modules/platform/identities/index.js";
import {
  IdentityScopesController,
  IdentityScopesRepository,
  IdentityScopesService,
  MemberAccountService,
  MemberListRepository,
  MemberOptionsService,
  MemberOrganizationGuard,
  MemberPolicy,
  MemberReader,
  MembersController,
  MembersRepository,
  MembersService,
  SchoolAdministratorService,
} from "../../src/modules/platform/members/index.js";
import {
  BindCodesRepository,
  GuardianBindController,
  GuardianBindFailureStore,
  GuardianBindService,
  GuardianLinksRepository,
  MobileLoginRepository,
  SchoolSearchRepository,
  StudentLoginFailureStore,
} from "../../src/modules/platform/mobile/index.js";
import {
  MenuManagementController,
  MenuManagementRepository,
  MenuManagementService,
  ModuleNavigationService,
  NavigationController,
  NavigationRepository,
  NavigationService,
} from "../../src/modules/platform/navigation/index.js";
import {
  CompanyOrganizationGuard,
  OrganizationsController,
  OrganizationsRepository,
  OrganizationsService,
} from "../../src/modules/platform/organizations/index.js";
import {
  ParamManagementService,
  ParamsController,
  ParamsRepository,
  ParamsService,
} from "../../src/modules/platform/params/index.js";
import {
  PortalController,
  PortalRepository,
  PortalService,
} from "../../src/modules/platform/portal/index.js";
import {
  PresetRolesController,
  PresetRolesRepository,
  PresetRolesService,
  TemplateReader,
} from "../../src/modules/platform/preset-roles/index.js";
import {
  RegionManagementController,
  RegionManagementRepository,
  RegionManagementService,
} from "../../src/modules/platform/regions/index.js";
import {
  RoleManagementController,
  RoleManagementRepository,
  RoleManagementService,
  RoleReader,
} from "../../src/modules/platform/role-management/index.js";
import {
  SchoolProfileGuard,
  SchoolProfilePolicy,
  SchoolProfilesController,
  SchoolProfilesRepository,
  SchoolProfilesService,
} from "../../src/modules/platform/school-profiles/index.js";
import {
  ScopeQueryController,
  ScopeQueryRepository,
  ScopeQueryService,
  ScopeRepository,
  ScopeService,
} from "../../src/modules/platform/scope/index.js";
import {
  ScopeCandidatesService,
  ScopeOptionsRepository,
} from "../../src/modules/platform/scope-candidates/index.js";
import { SchoolAccessService } from "../../src/modules/school/access/index.js";
import {
  AccessorsController,
  AccessorsRepository,
  AccessorsService,
} from "../../src/modules/school/accessors/index.js";
import {
  AgentGrantsController,
  AgentGrantsRepository,
  AgentGrantsService,
} from "../../src/modules/school/agent-grants/index.js";
import {
  ClassesController,
  ClassesRepository,
  ClassesService,
  ClassMutationsRepository,
  ClassMutationsService,
  ClassOptionsService,
  ClassWriteGuard,
} from "../../src/modules/school/classes/index.js";
import {
  CollegeMutationsService,
  CollegesController,
  CollegesRepository,
  CollegesService,
  CollegeWriteGuard,
  MajorsController,
} from "../../src/modules/school/colleges/index.js";
import {
  PromotionTransfersController,
  PromotionTransfersRepository,
  PromotionTransfersService,
} from "../../src/modules/school/promotion-transfers/index.js";
import {
  RolloverAdminController,
  RolloverController,
  RolloverExecutionService,
  RolloverPlanner,
  RolloverRepository,
  RolloverService,
} from "../../src/modules/school/rollover/index.js";
import {
  FaceRecognitionProvider,
  RopeController,
  RopeMutationsService,
  RopePkController,
  RopePkRepository,
  RopePkService,
  RopeRepository,
  RopeScreenController,
  RopeScreenPublicController,
  RopeScreenStore,
  RopeService,
  RopeSessionBroadcastService,
  RopeSessionRepository,
  RopeSessionService,
} from "../../src/modules/school/rope/index.js";
import {
  ScoresController,
  ScoresRepository,
  ScoresService,
} from "../../src/modules/school/scores/index.js";
import {
  SportsController,
  SportsRepository,
  SportsService,
} from "../../src/modules/school/sports/index.js";
import {
  StudentIndexController,
  StudentIndexRepository,
  StudentIndexService,
} from "../../src/modules/school/student-index/index.js";
import {
  StudentAccountService,
  StudentMutationsService,
  StudentsController,
  StudentsRepository,
  StudentsService,
  StudentWriteGuard,
} from "../../src/modules/school/students/index.js";
import {
  AssignmentMutationsService,
  AssignmentsRepository,
  AssignmentWriteGuard,
  TeacherMutationsService,
  TeachersController,
  TeachersRepository,
  TeachersService,
} from "../../src/modules/school/teachers/index.js";
import {
  TeachingClassesController,
  TeachingClassesRepository,
  TeachingClassesService,
  TeachingClassMutationsService,
  TeachingClassWriteGuard,
} from "../../src/modules/school/teaching-classes/index.js";
import {
  TransfersController,
  TransfersRepository,
  TransfersService,
} from "../../src/modules/school/transfers/index.js";
import { requestContextMiddleware } from "../../src/request-context.js";
import { SERVER_CONFIG } from "../../src/server-config.js";
import { authentication } from "./authentication.js";

export async function roleManagementFixture(
  withAuth = false,
  storage?: Pick<
    ServerConfig,
    | "S3_ENDPOINT"
    | "S3_BUCKET"
    | "S3_REGION"
    | "S3_ACCESS_KEY_ID"
    | "S3_SECRET_ACCESS_KEY"
  >,
  schoolControllers: Type[] = [],
  options: { remoteDatasource?: boolean } = {},
) {
  const postgres = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const pool = new pg.Pool({ connectionString: postgres.getConnectionUri() });
  // 容器回收时空闲连接被终止会冒错误事件；与生产池一致挂监听，避免收尾误报未处理异常。
  const swallowPoolError = () => {};
  pool.on("error", swallowPoolError);
  let remotePool: pg.Pool | undefined;
  let remoteUri: string | undefined;
  if (options.remoteDatasource) {
    await pool.query("CREATE DATABASE remote_school");
    remoteUri = postgres
      .getConnectionUri()
      .replace(/\/[^/]+$/, "/remote_school");
    remotePool = new pg.Pool({ connectionString: remoteUri });
    remotePool.on("error", swallowPoolError);
    await migrateOutbox(remotePool);
  }
  await migratePublic(pool);
  await migrateOutbox(pool);
  await syncCatalog(pool);
  await pool.query(
    "INSERT INTO public.regions(code,name,level,path) VALUES('990000','测试省',1,'990000')",
  );
  const pair = generateKeyPairSync("ed25519");
  const config = {
    ...storage,
    NODE_ENV: "test",
    FIELD_ENCRYPTION_KEY_VERSION: 1,
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    STUDENT_HMAC_KEY: randomBytes(32).toString("base64"),
    JWT_PRIVATE_KEY: pair.privateKey
      .export({ format: "der", type: "pkcs8" })
      .toString("base64"),
    JWT_KEY_ID: "role-management-test",
  } as ServerConfig;
  const security = await authentication(config);
  const module = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true })],
    controllers: [
      AgentGrantsController,
      AccessorsController,
      CollegesController,
      MajorsController,
      ClassesController,
      TeachersController,
      TeachingClassesController,
      RopeController,
      RopeScreenController,
      RopeScreenPublicController,
      RopePkController,
      SportsController,
      ScoresController,
      TransfersController,
      PromotionTransfersController,
      RolloverAdminController,
      RolloverController,
      StudentIndexController,
      StudentsController,
      OnboardingController,
      TasksController,
      NotificationsController,
      TodosController,
      PortalController,
      SubscriptionsController,
      TenantsController,
      OpsController,
      FeatureTogglesController,
      AgentGrantOverviewController,
      SchoolAppsController,
      ClientErrorsController,
      ...(storage
        ? [
            AgentGrantOverviewExportController,
            FilesController,
            SchoolFilesController,
            PlatformFilesController,
            ImportsController,
            ExportsController,
          ]
        : []),
      AuditQueryController,
      MenuManagementController,
      NavigationController,
      RegionManagementController,
      ParamsController,
      DictsController,
      NumberRulesController,
      AcademicController,
      SchoolProfilesController,
      IdentityScopesController,
      ...(withAuth ? [AuthController, IdentitiesController] : []),
      MembersController,
      RoleManagementController,
      PresetRolesController,
      OrganizationsController,
      DepartmentsController,
      DepartmentScopesController,
      ScopeOptionsController,
      ScopeQueryController,
      GuardianBindController,
      ...schoolControllers,
    ],
    providers: [
      {
        provide: DataSourceRegistry,
        useFactory: () =>
          new DataSourceRegistry({
            DATABASE_URL: postgres.getConnectionUri(),
            EXTRA_DATASOURCES: remoteUri ? { remote: remoteUri } : {},
          }),
      },
      OnboardingAdministratorService,
      OnboardingCompletionService,
      OnboardingRepository,
      ...outboxProviders,
      SubscriptionLifecycleService,
      OnboardingService,
      OnboardingSubmissionService,
      OnboardingResourceGuard,
      TasksRepository,
      SubscriptionRequestsRepository,
      SubscriptionRequestsService,
      SubscriptionsService,
      TenantsService,
      OpsService,
      OpsRepository,
      FeatureTogglesService,
      FeatureTogglesRepository,
      FeatureTogglePolicy,
      TenantsRepository,
      SubscriptionStateService,
      TasksService,
      NotificationsRepository,
      NotificationsService,
      TodosRepository,
      TodosService,
      PortalRepository,
      PortalService,
      TaskExecutionService,
      ...(storage
        ? [
            ObjectStorage,
            FileAccessService,
            FileBoundaryGuard,
            FilesRepository,
            FilesService,
            FilesExpiryService,
            ImportsService,
            ImportsExecutionService,
            ImportsRepository,
            ImportUndoApplier,
            ImportsUndoExecutionService,
            ImportsUndoService,
            ExportsService,
            ExportsExecutionService,
            ExportsRepository,
            TenantsExecutionService,
          ]
        : []),
      RolloverExecutionService,
      ClientErrorsRepository,
      ClientErrorsService,
      AuditQueryRepository,
      AuditQueryService,
      MenuManagementRepository,
      MenuManagementService,
      ModuleNavigationService,
      NavigationRepository,
      NavigationService,
      ParamsRepository,
      ParamsService,
      RegionManagementService,
      RegionManagementRepository,
      ParamManagementService,
      DictsRepository,
      DictsService,
      NumberRulesService,
      NumbersRepository,
      NumbersService,
      AcademicRepository,
      AcademicService,
      SchoolProfileGuard,
      SchoolProfilePolicy,
      SchoolProfilesRepository,
      SchoolProfilesService,
      ScopeQueryRepository,
      ScopeQueryService,
      ScopeRepository,
      ScopeService,
      IdentityScopesRepository,
      IdentityScopesService,
      ...security.providers,
      { provide: APP_GUARD, useClass: SchoolAccessGuard },
      { provide: SCHOOL_ACCESS_POLICY, useExisting: SchoolAccessService },
      SchoolAccessService,
      SchoolDataScopeRepository,
      SchoolDataScopeService,
      AgentGrantsRepository,
      AgentGrantsService,
      AccessorsRepository,
      AccessorsService,
      AgentGrantOverviewRepository,
      AgentGrantOverviewService,
      ClassMutationsRepository,
      ClassMutationsService,
      CollegesService,
      CollegesRepository,
      CollegeMutationsService,
      CollegeWriteGuard,
      ClassWriteGuard,
      ClassesRepository,
      ClassesService,
      ClassOptionsService,
      AssignmentsRepository,
      AssignmentMutationsService,
      AssignmentWriteGuard,
      TeachersRepository,
      TeachersService,
      TeacherMutationsService,
      TeachingClassesRepository,
      SportsRepository,
      SportsService,
      ScoresRepository,
      ScoresService,
      TeachingClassesService,
      TeachingClassMutationsService,
      TeachingClassWriteGuard,
      RopeRepository,
      RopeService,
      RopeMutationsService,
      RopeSessionRepository,
      RopeSessionService,
      RopeSessionBroadcastService,
      RopeScreenStore,
      FaceRecognitionProvider,
      RopePkRepository,
      RopePkService,
      // 未配置真实存储时，为会话拍照考勤的归属校验提供内存假存储，避免无 MinIO 的集成夹具无法解析 FilesService。
      // 配置了真实存储配置时，沿用上面的 ObjectStorage 真实实现，保证文件与导入导出测试不被假实现覆盖。
      ...(storage
        ? []
        : [
            {
              provide: ObjectStorage,
              useValue: {
                put: async () => {},
                remove: async () => {},
                read: async () => Buffer.alloc(0),
                download: async () => "http://127.0.0.1/test-file",
                onModuleInit: async () => {},
                onApplicationShutdown: () => {},
              },
            },
            FileAccessService,
            FilesRepository,
            FilesService,
          ]),
      TransfersRepository,
      TransfersService,
      PromotionTransfersRepository,
      PromotionTransfersService,
      RolloverRepository,
      RolloverPlanner,
      RolloverService,
      StudentIndexRepository,
      StudentIndexService,
      StudentsRepository,
      StudentsService,
      StudentMutationsService,
      StudentAccountService,
      StudentWriteGuard,
      ...(withAuth
        ? [
            AuthRepository,
            EmailCodeStore,
            AuthService,
            IdentitiesRepository,
            IdentitiesService,
          ]
        : []),
      MembersRepository,
      MembersService,
      MemberOrganizationGuard,
      MemberOptionsService,
      MemberPolicy,
      MemberReader,
      MemberListRepository,
      SchoolAdministratorService,
      MemberAccountService,
      MemberCredentials,
      PasswordHasher,
      RoleManagementRepository,
      RoleManagementService,
      RoleReader,
      DepartmentsRepository,
      DepartmentScopesRepository,
      DepartmentScopesService,
      TenantRepository,
      TenantService,
      TenantMigrator,
      BindCodesRepository,
      GuardianLinksRepository,
      MobileLoginRepository,
      SchoolSearchRepository,
      StudentLoginFailureStore,
      GuardianBindFailureStore,
      GuardianBindService,
      ScopeOptionsRepository,
      ScopeCandidatesService,
      DepartmentsService,
      DepartmentOrganizationGuard,
      DepartmentPresetsService,
      DepartmentStatisticsRepository,
      PresetRolesRepository,
      PresetRolesService,
      TemplateReader,
      CompanyOrganizationGuard,
      OrganizationsRepository,
      OrganizationsService,
      AccessTokenSigner,
      { provide: DRIZZLE, useValue: drizzle(pool) },
      { provide: SERVER_CONFIG, useValue: security.config },
      { provide: APP_FILTER, useClass: ApiExceptionFilter },
      { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
      { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    ],
  }).compile();
  const app = module.createNestApplication();
  app.use(requestContextMiddleware(app.get(ClsService)));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const seed = async (
    type:
      | "company"
      | "school"
      | "bureau"
      | "agent"
      | "teacher"
      | "student"
      | "parent",
    roleCode: string | null,
    organizationId?: string,
    identityTypeOverride?: string,
    client: "admin" | "mobile" = "admin",
  ) => {
    const userId = v7(),
      orgId = organizationId ?? v7(),
      identityId = v7(),
      sessionId = v7();
    const orgKind =
      type === "teacher" || type === "student" || type === "parent"
        ? "school"
        : type;
    const identityKind = identityTypeOverride ?? type;
    if (!organizationId)
      await pool.query(
        "INSERT INTO public.orgs(id,type,name,code,region_code) VALUES($1,$2,'角色测试组织',$3,$4)",
        [
          orgId,
          orgKind,
          orgId,
          orgKind === "school" || orgKind === "bureau" ? "990000" : null,
        ],
      );
    if (orgKind === "school") await seedSchoolService(pool, orgId);
    await pool.query(
      "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,'角色测试','test',false)",
      [userId, userId],
    );
    await pool.query(
      "INSERT INTO public.identities(id,user_id,org_id,type) VALUES($1,$2,$3,$4)",
      [identityId, userId, orgId, identityKind],
    );
    if (roleCode)
      await pool.query(
        "INSERT INTO public.identity_roles(identity_id,role_id) SELECT $1,id FROM public.roles WHERE code=$2",
        [identityId, roleCode],
      );
    await pool.query(
      "INSERT INTO public.user_sessions(id,user_id,identity_id,refresh_token_hash,client,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '1 day')",
      [
        sessionId,
        userId,
        identityId,
        sessionId.replaceAll("-", "").repeat(2),
        client,
      ],
    );
    const signer = app.get(AccessTokenSigner);
    return {
      userId,
      orgId,
      identityId,
      token: await signer.signIdentity({
        userId,
        sessionId,
        identityId,
        tokenVersion: 0,
        client,
      }),
      account: await signer.signAccount({
        userId,
        sessionId,
        tokenVersion: 0,
        client,
      }),
    };
  };
  const seedMobile = async (
    type: "teacher" | "student" | "parent",
    roleCode: string | null,
    organizationId?: string,
  ) => seed(type, roleCode, organizationId, type, "mobile");
  const admin = await seed("company", "company-super-admin");
  const request = (
    path = "",
    method = "GET",
    body?: unknown,
    token = admin.token,
    key = v7(),
  ) =>
    fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const detail = async (id: string, token = admin.token) => {
    const r = await request(`/roles/${id}`, "GET", undefined, token);
    expect(r.status).toBe(200);
    return successResponseSchema(roleDetailSchema).parse(await r.json()).data;
  };
  const list = async (token = admin.token, query = "") => {
    const r = await request(`/roles${query}`, "GET", undefined, token);
    expect(r.status).toBe(200);
    return successResponseSchema(roleListSchema).parse(await r.json()).data;
  };
  const create = async (code = "生产", token = admin.token) => {
    const baseRole = (await list(token)).find(
      (r) => r.kind === "preset" && r.name === code,
    );
    if (!baseRole) throw new Error("缺少基础角色");
    const r = await request(
      "/roles",
      "POST",
      {
        name: `自定义${code}`,
        baseRoleId: baseRole.id,
        dataScope: baseRole.dataScope,
      },
      token,
    );
    expect(r.status).toBe(201);
    return successResponseSchema(roleDetailSchema).parse(await r.json()).data;
  };
  return {
    pool,
    base,
    config: security.config,
    app,
    admin,
    seed,
    seedMobile,
    request,
    detail,
    list,
    create,
    stop: async () => {
      await app.close();
      await security.stop();
      await remotePool?.end();
      await pool.end();
      await postgres.stop();
    },
  };
}
export function roleInput(row: RoleDetail): SaveRoleGrants {
  return {
    version: row.version,
    dataScope: row.dataScope,
    grants: row.grants.map(({ app, feature, grant }) => ({
      app,
      feature,
      grant,
    })),
  };
}
