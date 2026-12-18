import {
  OnboardingAdministratorService,
  OnboardingCompletionService,
  OnboardingController,
  OnboardingRepository,
  OnboardingResourceGuard,
  OnboardingService,
  OnboardingSubmissionService,
} from "./modules/platform/onboarding/index.js";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import {
  APP_FILTER,
  APP_GUARD,
  APP_INTERCEPTOR,
  NestFactory,
} from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { loadConfig, loadDatabaseConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import { ClsModule, ClsService } from "nestjs-cls";
import { Logger, LoggerModule } from "nestjs-pino";
import { ApiExceptionFilter, ApiResponseInterceptor } from "./api-response.js";
import {
  ACCESS_TOKEN_VERIFIER,
  AUTH_CONTEXT_LOADER,
  AuthenticatedGuard,
} from "./core/authenticated.guard.js";
import {
  FEATURE_TOGGLE_POLICY,
  PermissionGuard,
  SCHOOL_SERVICE_POLICY,
} from "./core/permission.guard.js";
import {
  SCHOOL_ACCESS_POLICY,
  SchoolAccessGuard,
} from "./core/school-access.guard.js";
import { DataSourceRegistry, DRIZZLE } from "./database/registry.js";
import { HealthController } from "./health.js";
import { IdempotencyInterceptor } from "./idempotency.js";
import { AccessTokenSigner } from "./infra/auth/access-token-signer.js";
import { MemberCredentials } from "./infra/crypto/member-credentials.js";
import { PasswordHasher } from "./infra/crypto/password-hasher.js";
import { ObjectStorage } from "./infra/storage/object-storage.js";
import {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "./infra/tenant/index.js";
import {
  ClientErrorsController,
  ClientErrorsRepository,
  ClientErrorsService,
} from "./modules/foundation/client-errors/index.js";
import {
  ExportsController,
  ExportsExecutionService,
  ExportsRepository,
  ExportsService,
} from "./modules/foundation/exports/index.js";
import {
  FileAccessService,
  FileBoundaryGuard,
  FilesController,
  FilesExpiryService,
  FilesRepository,
  FilesService,
  PlatformFilesController,
  SchoolFilesController,
} from "./modules/foundation/files/index.js";
import {
  ImportsController,
  ImportsExecutionService,
  ImportsRepository,
  ImportsService,
  ImportsUndoService,
} from "./modules/foundation/imports/index.js";
import {
  NotificationsController,
  NotificationsRepository,
  NotificationsService,
} from "./modules/foundation/notifications/index.js";
import {
  NumberRulesController,
  NumberRulesService,
  NumbersRepository,
  NumbersService,
} from "./modules/foundation/numbers/index.js";
import { outboxProviders } from "./modules/foundation/outbox/index.js";
import {
  TaskExecutionService,
  TasksController,
  TasksRepository,
  TasksService,
} from "./modules/foundation/tasks/index.js";
import {
  TodosController,
  TodosRepository,
  TodosService,
} from "./modules/foundation/todos/index.js";
import {
  AcademicController,
  AcademicRepository,
  AcademicService,
} from "./modules/platform/academic/index.js";
import { AgentGrantOverviewExportController } from "./modules/platform/agent-grant-overview/agent-grant-overview-export.controller.js";
import {
  AgentGrantOverviewController,
  AgentGrantOverviewRepository,
  AgentGrantOverviewService,
} from "./modules/platform/agent-grant-overview/index.js";
import {
  AuditPartitionsRepository,
  AuditPartitionsService,
  AuditQueryController,
  AuditQueryRepository,
  AuditQueryService,
} from "./modules/platform/audit/index.js";
import { AuthController } from "./modules/platform/auth/auth.controller.js";
import { AuthRepository } from "./modules/platform/auth/auth.repository.js";
import { AuthService } from "./modules/platform/auth/auth.service.js";
import { EmailCodeStore } from "./modules/platform/auth/email-code.store.js";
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
} from "./modules/platform/departments/index.js";
import {
  DictsController,
  DictsRepository,
  DictsService,
} from "./modules/platform/dicts/index.js";
import {
  FeatureTogglePolicy,
  FeatureTogglesController,
  FeatureTogglesRepository,
  FeatureTogglesService,
} from "./modules/platform/feature-toggles/index.js";
import {
  IdentitiesController,
  IdentitiesRepository,
  IdentitiesService,
} from "./modules/platform/identities/index.js";
import {
  AuthContextService,
  ContextRepository,
  IdentityContextService,
} from "./modules/platform/identity-context/index.js";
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
} from "./modules/platform/members/index.js";
import {
  BindCodesRepository,
  GuardianBindController,
  GuardianBindFailureStore,
  GuardianBindService,
  GuardianLinksRepository,
  MobileAuthController,
  MobileAuthService,
  MobileLoginRepository,
  SchoolSearchRepository,
  StudentLoginFailureStore,
} from "./modules/platform/mobile/index.js";
import {
  MenuManagementController,
  MenuManagementRepository,
  MenuManagementService,
  ModuleNavigationService,
  NavigationController,
  NavigationRepository,
  NavigationService,
} from "./modules/platform/navigation/index.js";
import {
  OpsController,
  OpsRepository,
  OpsService,
} from "./modules/platform/ops/index.js";
import {
  CompanyOrganizationGuard,
  OrganizationsController,
  OrganizationsRepository,
  OrganizationsService,
} from "./modules/platform/organizations/index.js";
import {
  ParamManagementService,
  ParamsController,
  ParamsRepository,
  ParamsService,
} from "./modules/platform/params/index.js";
import {
  PortalController,
  PortalRepository,
  PortalService,
} from "./modules/platform/portal/index.js";
import {
  PresetRolesController,
  PresetRolesRepository,
  PresetRolesService,
  TemplateReader,
} from "./modules/platform/preset-roles/index.js";
import {
  RegionManagementController,
  RegionManagementRepository,
  RegionManagementService,
  RegionsController,
  RegionsRepository,
  RegionsService,
} from "./modules/platform/regions/index.js";
import {
  RoleManagementController,
  RoleManagementRepository,
  RoleManagementService,
  RoleReader,
} from "./modules/platform/role-management/index.js";
import {
  AdministratorRepository,
  AdministratorService,
  RolesRepository,
  RolesService,
} from "./modules/platform/roles/index.js";
import {
  SchoolProfileGuard,
  SchoolProfilePolicy,
  SchoolProfilesController,
  SchoolProfilesRepository,
  SchoolProfilesService,
} from "./modules/platform/school-profiles/index.js";
import {
  ScopeQueryController,
  ScopeQueryRepository,
  ScopeQueryService,
  ScopeRepository,
  ScopeService,
} from "./modules/platform/scope/index.js";
import {
  ScopeCandidatesService,
  ScopeOptionsRepository,
} from "./modules/platform/scope-candidates/index.js";
import {
  SchoolAppsController,
  SubscriptionLifecycleService,
  SubscriptionRepository,
  SubscriptionRequestsRepository,
  SubscriptionRequestsService,
  SubscriptionStateService,
  SubscriptionsController,
  SubscriptionsService,
} from "./modules/platform/subscription/index.js";
import {
  TenantsController,
  TenantsExecutionService,
  TenantsRepository,
  TenantsService,
} from "./modules/platform/tenants/index.js";
import { SchoolAccessService } from "./modules/school/access/index.js";
import {
  AccessorsController,
  AccessorsRepository,
  AccessorsService,
} from "./modules/school/accessors/index.js";
import {
  AgentGrantsController,
  AgentGrantsRepository,
  AgentGrantsService,
} from "./modules/school/agent-grants/index.js";
import {
  ClassesController,
  ClassesRepository,
  ClassesService,
  ClassMutationsRepository,
  ClassMutationsService,
  ClassOptionsService,
  ClassWriteGuard,
} from "./modules/school/classes/index.js";
import {
  CollegeMutationsService,
  CollegesController,
  CollegesRepository,
  CollegesService,
  CollegeWriteGuard,
  MajorsController,
} from "./modules/school/colleges/index.js";
import {
  SchoolDataScopeRepository,
  SchoolDataScopeService,
} from "./modules/school/data-scope/index.js";
import {
  PromotionTransfersController,
  PromotionTransfersRepository,
  PromotionTransfersService,
} from "./modules/school/promotion-transfers/index.js";
import {
  RolloverAdminController,
  RolloverController,
  RolloverPlanner,
  RolloverRepository,
  RolloverService,
} from "./modules/school/rollover/index.js";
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
} from "./modules/school/rope/index.js";
import {
  ScoresController,
  ScoresRepository,
  ScoresService,
} from "./modules/school/scores/index.js";
import {
  SportsController,
  SportsRepository,
  SportsService,
} from "./modules/school/sports/index.js";
import {
  StudentIndexController,
  StudentIndexRepository,
  StudentIndexService,
} from "./modules/school/student-index/index.js";
import {
  StudentAccountService,
  StudentMutationsService,
  StudentsController,
  StudentsRepository,
  StudentsService,
  StudentWriteGuard,
} from "./modules/school/students/index.js";
import {
  AssignmentMutationsService,
  AssignmentsRepository,
  AssignmentWriteGuard,
  TeacherMutationsService,
  TeachersController,
  TeachersRepository,
  TeachersService,
  TeacherWriteGuard,
} from "./modules/school/teachers/index.js";
import {
  TeachingClassesController,
  TeachingClassesRepository,
  TeachingClassesService,
  TeachingClassMutationsService,
  TeachingClassWriteGuard,
} from "./modules/school/teaching-classes/index.js";
import {
  TransfersController,
  TransfersRepository,
  TransfersService,
} from "./modules/school/transfers/index.js";
import { RateLimitGuard } from "./rate-limit.js";
import { requestContextMiddleware } from "./request-context.js";
import { SERVER_CONFIG } from "./server-config.js";
import { withZodSchemas } from "./zod-route.js";

const config = loadConfig("server");
const databaseConfig = loadDatabaseConfig();

@Module({
  imports: [
    ClsModule.forRoot({ global: true }),
    LoggerModule.forRoot({
      pinoHttp: {
        customProps: (request) => ({ traceId: request.id }),
        ...createLoggerOptions(
          config.NODE_ENV,
          "smart-sport-server",
          Boolean(process.stdout.isTTY),
        ),
        ...(config.NODE_ENV === "development"
          ? {
              customLogLevel: (_request, response, error) =>
                error || response.statusCode >= 500
                  ? "error"
                  : response.statusCode >= 400
                    ? "warn"
                    : "info",
              customSuccessMessage: (request, response, duration) =>
                `${request.method} ${request.url?.split("?")[0]} → ${response.statusCode} (${duration} ms)`,
              customErrorMessage: (request, response) =>
                `${request.method} ${request.url?.split("?")[0]} → ${response.statusCode} 请求失败`,
            }
          : {}),
      },
    }),
  ],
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
    StudentIndexController,
    TransfersController,
    PromotionTransfersController,
    RolloverAdminController,
    RolloverController,
    StudentsController,
    OnboardingController,
    TasksController,
    NotificationsController,
    TodosController,
    PortalController,
    FilesController,
    SchoolFilesController,
    PlatformFilesController,
    ImportsController,
    ExportsController,
    ClientErrorsController,
    AuditQueryController,
    MenuManagementController,
    ParamsController,
    DictsController,
    NumberRulesController,
    AcademicController,
    SchoolProfilesController,
    IdentityScopesController,
    MembersController,
    HealthController,
    SubscriptionsController,
    TenantsController,
    OpsController,
    FeatureTogglesController,
    AgentGrantOverviewController,
    AgentGrantOverviewExportController,
    SchoolAppsController,
    AuthController,
    MobileAuthController,
    GuardianBindController,
    RegionManagementController,
    RegionsController,
    OrganizationsController,
    IdentitiesController,
    NavigationController,
    PresetRolesController,
    RoleManagementController,
    DepartmentsController,
    DepartmentScopesController,
    ScopeOptionsController,
    ScopeQueryController,
  ],
  providers: [
    AgentGrantsRepository,
    AgentGrantsService,
    AccessorsRepository,
    AccessorsService,
    AgentGrantOverviewRepository,
    AgentGrantOverviewService,
    OnboardingAdministratorService,
    OnboardingCompletionService,
    OnboardingRepository,
    OnboardingService,
    OnboardingSubmissionService,
    OnboardingResourceGuard,
    ...outboxProviders,
    SubscriptionRepository,
    SubscriptionStateService,
    SubscriptionLifecycleService,
    SubscriptionRequestsRepository,
    SubscriptionRequestsService,
    SubscriptionsService,
    TenantsService,
    OpsService,
    OpsRepository,
    FeatureTogglesService,
    FeatureTogglesRepository,
    FeatureTogglePolicy,
    TenantsExecutionService,
    TenantsRepository,
    { provide: SCHOOL_SERVICE_POLICY, useExisting: SubscriptionStateService },
    { provide: FEATURE_TOGGLE_POLICY, useExisting: FeatureTogglePolicy },
    TenantRepository,
    TenantService,
    TenantMigrator,
    TasksRepository,
    TasksService,
    NotificationsRepository,
    NotificationsService,
    TodosRepository,
    TodosService,
    PortalRepository,
    PortalService,
    TaskExecutionService,
    ObjectStorage,
    FileAccessService,
    FileBoundaryGuard,
    FilesRepository,
    FilesService,
    FilesExpiryService,
    ImportsService,
    ImportsExecutionService,
    ImportsRepository,
    ImportsUndoService,
    ExportsService,
    ExportsExecutionService,
    ExportsRepository,
    ClientErrorsRepository,
    ClientErrorsService,
    AuditQueryRepository,
    AuditQueryService,
    AuditPartitionsRepository,
    AuditPartitionsService,
    MenuManagementRepository,
    MenuManagementService,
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
    SchoolDataScopeRepository,
    SchoolDataScopeService,
    IdentityScopesRepository,
    IdentityScopesService,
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
    AuthRepository,
    EmailCodeStore,
    AuthService,
    MobileLoginRepository,
    SchoolSearchRepository,
    StudentLoginFailureStore,
    MobileAuthService,
    BindCodesRepository,
    GuardianLinksRepository,
    GuardianBindFailureStore,
    GuardianBindService,
    IdentitiesRepository,
    NavigationRepository,
    NavigationService,
    ModuleNavigationService,
    IdentitiesService,
    AccessTokenSigner,
    PasswordHasher,
    { provide: APP_GUARD, useClass: AuthenticatedGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: SchoolAccessGuard },
    { provide: SCHOOL_ACCESS_POLICY, useExisting: SchoolAccessService },
    SchoolAccessService,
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
    TeacherWriteGuard,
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
    StudentIndexRepository,
    StudentIndexService,
    StudentsRepository,
    StudentsService,
    TransfersRepository,
    TransfersService,
    PromotionTransfersRepository,
    PromotionTransfersService,
    RolloverRepository,
    RolloverPlanner,
    RolloverService,
    StudentMutationsService,
    StudentAccountService,
    StudentWriteGuard,
    AuthContextService,
    { provide: AUTH_CONTEXT_LOADER, useExisting: AuthContextService },
    { provide: ACCESS_TOKEN_VERIFIER, useExisting: AccessTokenSigner },
    RegionsRepository,
    RegionsService,
    OrganizationsRepository,
    OrganizationsService,
    CompanyOrganizationGuard,
    PresetRolesRepository,
    PresetRolesService,
    TemplateReader,
    AdministratorRepository,
    AdministratorService,
    RolesRepository,
    RolesService,
    RoleManagementRepository,
    RoleManagementService,
    RoleReader,
    DepartmentsRepository,
    DepartmentScopesRepository,
    DepartmentScopesService,
    ScopeOptionsRepository,
    ScopeCandidatesService,
    DepartmentsService,
    DepartmentStatisticsRepository,
    DepartmentPresetsService,
    DepartmentOrganizationGuard,
    ContextRepository,
    IdentityContextService,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: SERVER_CONFIG, useValue: config },
    {
      provide: DataSourceRegistry,
      useFactory: () => new DataSourceRegistry(databaseConfig),
    },
    {
      provide: DRIZZLE,
      inject: [DataSourceRegistry],
      useFactory: (registry: DataSourceRegistry) => registry.get().db,
    },
  ],
})
class ServerModule {}

const app = await NestFactory.create<NestExpressApplication>(ServerModule, {
  bufferLogs: true,
});
app.useLogger(app.get(Logger));
app.use(requestContextMiddleware(app.get(ClsService)));
app.useBodyParser("json", { limit: "1mb" });
app.useBodyParser("urlencoded", { limit: "1mb", extended: true });
app.enableShutdownHooks();
if (config.apiDocsEnabled && config.NODE_ENV === "development") {
  const options = new DocumentBuilder()
    .setTitle("智慧体育云平台 API")
    .setVersion("1.0")
    .build();
  SwaggerModule.setup(
    "api/docs",
    app,
    () => withZodSchemas(SwaggerModule.createDocument(app, options)),
    {
      jsonDocumentUrl: "api/docs/openapi.json",
      raw: ["json"],
    },
  );
}
await app.listen(config.PORT, config.HOST);

app.get(Logger).log(`后端服务已启动：http://${config.HOST}:${config.PORT}`);
