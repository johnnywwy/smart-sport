import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { SCHOOL_SERVICE_POLICY } from "../../../core/permission.guard.js";
import { DataSourceRegistry, DRIZZLE } from "../../../database/registry.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { PasswordHasher } from "../../../infra/crypto/password-hasher.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "../../../infra/tenant/index.js";
import { SERVER_CONFIG } from "../../../server-config.js";
import {
  AgentGrantOverviewRepository,
  AgentGrantOverviewService,
} from "../../platform/agent-grant-overview/index.js";
import {
  ContextRepository,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  MemberAccountService,
  MemberPolicy,
  MembersRepository,
} from "../../platform/members/index.js";
import {
  GuardianLinksRepository,
  MobileLoginRepository,
} from "../../platform/mobile/index.js";
import {
  ParamsRepository,
  ParamsService,
} from "../../platform/params/index.js";
import { RolesRepository, RolesService } from "../../platform/roles/index.js";
import { ScopeRepository, ScopeService } from "../../platform/scope/index.js";
import {
  SubscriptionRepository,
  SubscriptionStateService,
} from "../../platform/subscription/index.js";
import {
  TenantsExecutionService,
  TenantsRepository,
} from "../../platform/tenants/index.js";
import { AgentGrantsRepository } from "../../school/agent-grants/index.js";
import {
  ClassesRepository,
  ClassesService,
  ClassMutationsRepository,
  ClassMutationsService,
  ClassOptionsService,
} from "../../school/classes/index.js";
import {
  CollegeMutationsService,
  CollegesRepository,
  CollegesService,
} from "../../school/colleges/index.js";
import {
  SchoolDataScopeRepository,
  SchoolDataScopeService,
} from "../../school/data-scope/index.js";
import {
  PromotionTransfersRepository,
  PromotionTransfersService,
} from "../../school/promotion-transfers/index.js";
import {
  RolloverExecutionService,
  RolloverPlanner,
  RolloverRepository,
} from "../../school/rollover/index.js";
import {
  RopePkRepository,
  RopePkService,
  RopeSessionBroadcastService,
  RopeSessionRepository,
} from "../../school/rope/index.js";
import { ScoresRepository, ScoresService } from "../../school/scores/index.js";
import { SportsRepository } from "../../school/sports/index.js";
import {
  StudentIndexRepository,
  StudentIndexService,
} from "../../school/student-index/index.js";
import {
  StudentMutationsService,
  StudentsRepository,
  StudentsService,
} from "../../school/students/index.js";
import {
  AssignmentMutationsService,
  AssignmentsRepository,
  TeacherMutationsService,
  TeachersRepository,
  TeachersService,
} from "../../school/teachers/index.js";
import {
  TeachingClassesRepository,
  TeachingClassesService,
  TeachingClassMutationsService,
} from "../../school/teaching-classes/index.js";
import {
  ExportsExecutionService,
  ExportsRepository,
  ExportsService,
} from "../exports/index.js";
import {
  FileAccessService,
  FilesRepository,
  FilesService,
} from "../files/index.js";
import {
  ImportsExecutionService,
  ImportsRepository,
  ImportsUndoExecutionService,
  ImportUndoApplier,
} from "../imports/index.js";
import {
  NotificationsRepository,
  NotificationsService,
} from "../notifications/index.js";
import { NumbersRepository, NumbersService } from "../numbers/index.js";
import { outboxProviders } from "../outbox/index.js";
import {
  TaskExecutionService,
  TasksRepository,
  TasksService,
} from "../tasks/index.js";
import { TodosRepository, TodosService } from "../todos/index.js";

/** worker 端只补齐导入/导出执行所需的仓储与服务；不装配 HTTP guard 与拦截器。 */
@Module({})
class JobExecutionModule {}

/** worker 与 HTTP 应用共用实现，只需要对象存储、加密与身份缓存所需的配置项。 */
export type JobExecutionConfig = Pick<
  WorkerConfig,
  | "NODE_ENV"
  | "REDIS_URL"
  | "S3_ENDPOINT"
  | "S3_REGION"
  | "S3_BUCKET"
  | "S3_ACCESS_KEY_ID"
  | "S3_SECRET_ACCESS_KEY"
  | "FIELD_ENCRYPTION_KEY"
  | "FIELD_ENCRYPTION_KEY_VERSION"
  | "FIELD_ENCRYPTION_KEYS_JSON"
  | "STUDENT_HMAC_KEY"
>;

/** 与 HTTP 应用共用实现，但 worker 不在启动阶段要求存储桶已就绪。 */
class WorkerObjectStorage extends ObjectStorage {
  override async onModuleInit() {
    // 桶检查延后到具体任务读写对象时，避免 MinIO 抖动导致 worker 整体退出。
  }
}

/**
 * worker 启动时构建一次执行上下文。存储桶不在启动阶段校验：MinIO 不可用时
 * 只让具体任务失败重试，不让整个 worker 进程退出。
 */
export async function createJobExecutions(input: {
  config: JobExecutionConfig;
  database: DatabaseConfig;
}) {
  const dataSources = new DataSourceRegistry(input.database);
  const app = await NestFactory.createApplicationContext(
    {
      module: JobExecutionModule,
      providers: [
        { provide: DataSourceRegistry, useValue: dataSources },
        {
          provide: DRIZZLE,
          inject: [DataSourceRegistry],
          useFactory: (sources: DataSourceRegistry) => sources.get().db,
        },
        { provide: SERVER_CONFIG, useValue: input.config },
        { provide: ObjectStorage, useClass: WorkerObjectStorage },
        ...outboxProviders,
        SubscriptionRepository,
        SubscriptionStateService,
        {
          provide: SCHOOL_SERVICE_POLICY,
          useExisting: SubscriptionStateService,
        },
        TenantRepository,
        TenantService,
        TenantMigrator,
        TasksRepository,
        TasksService,
        NotificationsRepository,
        NotificationsService,
        TaskExecutionService,
        FileAccessService,
        FilesRepository,
        FilesService,
        ImportsRepository,
        ImportsExecutionService,
        ImportUndoApplier,
        ImportsUndoExecutionService,
        ExportsRepository,
        ExportsService,
        ExportsExecutionService,
        RopePkRepository,
        RopePkService,
        RopeSessionRepository,
        RopeSessionBroadcastService,
        TenantsRepository,
        TenantsExecutionService,
        TodosRepository,
        TodosService,
        AgentGrantOverviewRepository,
        AgentGrantOverviewService,
        NumbersRepository,
        NumbersService,
        ContextRepository,
        IdentityContextService,
        RolesRepository,
        RolesService,
        ScopeRepository,
        ScopeService,
        AgentGrantsRepository,
        SchoolDataScopeRepository,
        SchoolDataScopeService,
        MembersRepository,
        MemberPolicy,
        MemberAccountService,
        MemberCredentials,
        PasswordHasher,
        ClassMutationsRepository,
        ClassMutationsService,
        CollegesService,
        CollegesRepository,
        CollegeMutationsService,
        ClassesRepository,
        ClassesService,
        ClassOptionsService,
        AssignmentsRepository,
        AssignmentMutationsService,
        TeachersRepository,
        TeachersService,
        TeacherMutationsService,
        TeachingClassesRepository,
        TeachingClassesService,
        TeachingClassMutationsService,
        ScoresRepository,
        ScoresService,
        SportsRepository,
        MobileLoginRepository,
        GuardianLinksRepository,
        StudentIndexRepository,
        StudentIndexService,
        StudentsRepository,
        StudentsService,
        StudentMutationsService,
        ParamsRepository,
        ParamsService,
        RolloverRepository,
        RolloverPlanner,
        RolloverExecutionService,
        PromotionTransfersRepository,
        PromotionTransfersService,
      ],
    },
    { logger: false, abortOnError: false },
  ).catch(async (error: unknown) => {
    await dataSources.onApplicationShutdown();
    throw error;
  });
  return {
    imports: app.get(ImportsExecutionService),
    importsUndo: app.get(ImportsUndoExecutionService),
    exports: app.get(ExportsExecutionService),
    tenantExports: app.get(TenantsExecutionService),
    rollover: app.get(RolloverExecutionService),
    close: async () => {
      await app.close();
      await dataSources.onApplicationShutdown();
    },
  };
}
