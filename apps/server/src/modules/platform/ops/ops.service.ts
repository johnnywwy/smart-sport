import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type DeclaredPermissionCode,
  opsFailedTasksSchema,
  opsOverviewSchema,
  opsQueueFailuresSchema,
  opsTenantMigrationsSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantMigrator } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { OpsRepository } from "./ops.repository.js";

const VIEW = "system:ops:view";
const UPDATE = "system:ops:update";

type Metadata = { traceId: string; ip: string; userAgent: string };

const RETRYABLE = new Set(["provisioning", "failed"]);

@Injectable()
export class OpsService {
  constructor(
    @Inject(OpsRepository) private readonly repository: OpsRepository,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TenantMigrator) private readonly migrator: TenantMigrator,
  ) {}

  overview(actor: IdentityContext) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      const counts = await this.repository.counts();
      return opsOverviewSchema.parse(counts);
    });
  }

  queueFailures(actor: IdentityContext) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      const { items, sources } = await this.repository.queueFailures();
      const canRetry = fresh.permissions.has(UPDATE);
      return opsQueueFailuresSchema.parse({
        items: items.map((item) => ({
          ...item,
          updatedAt: item.updatedAt.toISOString(),
          allowedActions: canRetry ? (["retry"] as const) : [],
        })),
        sources,
      });
    });
  }

  tenantMigrations(actor: IdentityContext) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      const rows = await this.repository.tenantMigrations();
      return opsTenantMigrationsSchema.parse({
        items: rows.map((row) => ({
          schoolId: row.tenant.schoolId,
          schoolName: row.schoolName,
          schemaName: row.tenant.schemaName,
          datasource: row.tenant.datasource,
          schemaVersion: row.tenant.schemaVersion,
          status: row.tenant.status,
          lastError: row.tenant.lastError,
          version: row.tenant.version,
          canRetry: RETRYABLE.has(row.tenant.status),
          allowedActions:
            RETRYABLE.has(row.tenant.status) && fresh.permissions.has(UPDATE)
              ? (["retry"] as const)
              : [],
        })),
      });
    });
  }

  failedTasks(actor: IdentityContext) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      const rows = await this.repository.failedTasks();
      return opsFailedTasksSchema.parse({
        items: rows.map((row) => ({
          id: row.id,
          no: row.no,
          type: row.type,
          schoolId: row.schoolId,
          status: row.status,
          error: row.error,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          version: row.version,
        })),
      });
    });
  }

  /**
   * 死信重置：只把已终态失败的事件放回 pending 并清零次数；
   * 不改载荷，不直接投递，仍由 outbox 调度器按退避重新投递。
   */
  async retryQueueFailure(
    actor: IdentityContext,
    datasource: string,
    id: string,
    metadata: Metadata,
  ) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const fresh = await this.fresh(actor);
      this.platform(fresh, UPDATE);
      const reset = await this.repository.resetQueueFailure(
        datasource.toLowerCase(),
        id.toLowerCase(),
        fresh.identityId,
      );
      if (!reset) throw new ApiException(90004);
      await this.repository.audit(tx, {
        id: v7(),
        userId: fresh.userId,
        identityId: fresh.identityId,
        orgId: fresh.orgId,
        schoolId: null,
        action: "ops.queue_retry",
        targetType: "outbox_event",
        targetId: id.toLowerCase(),
        changes: { datasource: datasource.toLowerCase(), topic: reset.topic },
        ...metadata,
        createdAt: new Date(),
      });
      return { id: reset.id.toLowerCase() };
    });
  }

  /**
   * 学校迁移重试复用 TenantMigrator 单校入口：
   * 只接受登记为 provisioning/failed 的学校，版本由调用方乐观锁携带；
   * 迁移器内部另取会话锁并以目标历史为准，失败保留 failed 登记。
   */
  async retryTenantMigration(
    actor: IdentityContext,
    schoolId: string,
    version: number,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    const checked = await this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const fresh = await this.fresh(actor);
      this.platform(fresh, UPDATE);
      const row = await this.repository.tenantBySchool(schoolId, tx);
      if (!row) throw new ApiException(90004);
      if (row.tenant.version !== version) throw new ApiException(90002);
      if (!RETRYABLE.has(row.tenant.status)) throw new ApiException(13006);
      return { fresh, status: row.tenant.status };
    });
    const result = await this.migrator.migrateSchool(schoolId);
    await this.repository.transaction(async (tx) => {
      await this.repository.audit(tx, {
        id: v7(),
        userId: checked.fresh.userId,
        identityId: checked.fresh.identityId,
        orgId: checked.fresh.orgId,
        schoolId,
        action: "ops.tenant_retry",
        targetType: "school_tenant",
        targetId: schoolId,
        changes: { fromStatus: checked.status, resultStatus: result.status },
        ...metadata,
        createdAt: new Date(),
      });
    });
    return result;
  }

  private platform(actor: IdentityContext, permission: DeclaredPermissionCode) {
    if (actor.identityType !== "company" || !actor.permissions.has(permission))
      throw new ApiException(11101);
  }

  private async fresh(actor: IdentityContext) {
    const { context } = await this.contexts.loadSnapshot(
      actor.identityId,
      actor.client,
    );
    if (
      context.userId !== actor.userId ||
      context.tokenVersion !== actor.tokenVersion
    )
      throw new ApiException(10005);
    return context;
  }

  private async stable<T>(
    actor: IdentityContext,
    read: (fresh: IdentityContext) => Promise<T>,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      try {
        const result = await read(context);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("身份权限正在变更，请重试");
  }
}
