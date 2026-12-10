import {
  Inject,
  Injectable,
  type OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type DeclaredPermissionCode,
  type Tenant,
  type TenantListQuery,
  tenantListSchema,
  tenantSchema,
} from "@smart-sport/contracts";
import { sql } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { DataSourceRegistry } from "../../../database/registry.js";
import { MigrationRegistry } from "../../../infra/tenant/index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TasksService } from "../../foundation/tasks/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { ScopeService } from "../scope/index.js";
import {
  type TenantDeliveryRow,
  type TenantRow,
  TenantsRepository,
} from "./tenants.repository.js";

const VIEW = "platform:onboarding:view";
const UPDATE = "platform:subscription:update";
const APPROVE = "platform:subscription:approve";

type Metadata = { traceId: string; ip: string; userAgent: string };

const SCHOOL_TABLES = [
  "colleges",
  "majors",
  "classes",
  "teaching_classes",
  "students",
  "teaching_class_students",
  "student_enrollments",
  "teacher_profiles",
  "teacher_assignments",
  "_migrations",
] as const;

export { SCHOOL_TABLES };

@Injectable()
export class TenantsService implements OnModuleInit {
  constructor(
    @Inject(TenantsRepository) private readonly repository: TenantsRepository,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
  ) {}

  /** 交付待办必须由另一位有权人确认：发起人自审时整笔处理回滚。 */
  onModuleInit() {
    this.todos.registerHandler(
      "tenant_delivery_confirm",
      async (_tx, todo, _decision, actor) => {
        if (todo.createdBy === actor.identityId) throw new ApiException(13004);
      },
    );
  }

  list(actor: IdentityContext, query: TenantListQuery) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      const scope = await this.scopes.resolve(fresh.identityId, VIEW);
      const schoolIds =
        scope.kind === "all-schools"
          ? null
          : scope.kind === "schools"
            ? scope.schoolIds
            : [];
      const { rows, total } = await this.repository.list(
        schoolIds,
        query.status,
        query.page,
        query.pageSize,
      );
      const items = await Promise.all(
        rows.map(async (row) =>
          this.toResponse(row.tenant, row.schoolName, fresh, null),
        ),
      );
      return tenantListSchema.parse({
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
      });
    });
  }

  detail(actor: IdentityContext, schoolId: string) {
    schoolId = schoolId.toLowerCase();
    return this.stable(actor, async (fresh) => {
      this.platform(fresh, VIEW);
      await this.scopes.requireSchool(fresh.identityId, VIEW, schoolId);
      const row = await this.repository.tenant(schoolId);
      if (!row) throw new ApiException(90004);
      return this.toResponse(row.tenant, row.schoolName, fresh, null);
    });
  }

  async exportSchool(
    actor: IdentityContext,
    schoolId: string,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lockPolicy(tx);
      const fresh = await this.fresh(actor);
      this.platform(fresh, UPDATE);
      await this.scopes.requireSchool(fresh.identityId, UPDATE, schoolId);
      const row = await this.repository.tenant(schoolId, tx);
      if (!row) throw new ApiException(90004);
      if (
        row.tenant.status === "provisioning" ||
        row.tenant.status === "destroyed"
      )
        throw new ApiException(13006);
      if (await this.repository.pendingExport(schoolId, tx))
        throw new ApiException(90002);
      const task = await this.tasks.create(
        fresh,
        { type: "tenant_export", schoolId },
        tx,
      );
      const request = await this.repository.createExportRequest(tx, {
        id: v7(),
        taskId: task.id,
        identityId: fresh.identityId,
        orgId: fresh.orgId,
        schoolId,
        status: "queued",
        rowCount: 0,
        createdBy: fresh.identityId,
        updatedBy: fresh.identityId,
      });
      await this.outbox.append(
        tx,
        {
          topic: "tenant.export.requested",
          schoolId,
          payload: { recordId: request.id, version: request.version },
        },
        fresh.identityId,
      );
      await this.repository.audit(tx, {
        id: v7(),
        userId: fresh.userId,
        identityId: fresh.identityId,
        orgId: fresh.orgId,
        schoolId,
        action: "tenant.export",
        targetType: "school_tenant",
        targetId: schoolId,
        changes: { taskId: task.id, requestId: request.id },
        ...metadata,
        createdAt: new Date(),
      });
      return { task };
    });
  }

  async archive(
    actor: IdentityContext,
    schoolId: string,
    version: number,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    const client = await this.sources.get().pool.connect();
    const registry = new MigrationRegistry(client);
    try {
      await registry.lock(schoolId);
      return await this.repository.transaction(async (tx) => {
        await this.repository.lockPolicy(tx);
        const fresh = await this.fresh(actor);
        this.platform(fresh, UPDATE);
        await this.scopes.requireSchool(fresh.identityId, UPDATE, schoolId);
        const row = await this.repository.tenant(schoolId, tx);
        if (!row) throw new ApiException(90004);
        if (row.tenant.version !== version) throw new ApiException(90002);
        if (
          row.tenant.status === "archived" ||
          row.tenant.status === "destroyed"
        )
          throw new ApiException(13006);
        const updated = await this.repository.setTenantStatus(tx, {
          schoolId,
          version,
          status: "archived",
          actorId: fresh.identityId,
        });
        if (!updated) throw new ApiException(90002);
        const school = await this.repository.tenant(schoolId, tx);
        if (!school) throw new ApiException(90004);
        await this.repository.audit(tx, {
          id: v7(),
          userId: fresh.userId,
          identityId: fresh.identityId,
          orgId: fresh.orgId,
          schoolId,
          action: "tenant.archive",
          targetType: "school_tenant",
          targetId: schoolId,
          changes: { status: [row.tenant.status, "archived"] },
          ...metadata,
          createdAt: new Date(),
        });
        return this.toResponse(school.tenant, school.schoolName, fresh, null);
      });
    } finally {
      try {
        await registry.unlock(schoolId);
      } catch {
        // 连接即将释放，回收锁失败不掩盖业务结果。
      }
      client.release();
    }
  }

  async destroy(
    actor: IdentityContext,
    schoolId: string,
    version: number,
    metadata: Metadata,
  ) {
    schoolId = schoolId.toLowerCase();
    const client = await this.sources.get().pool.connect();
    const registry = new MigrationRegistry(client);
    let fresh: IdentityContext;
    let tenant: TenantRow;
    try {
      await registry.lock(schoolId);
      // 先在短事务里复核身份、范围、版本与交付确认，再做不可逆的删 schema。
      const checked = await this.repository.transaction(async (tx) => {
        await this.repository.lockPolicy(tx);
        const actorFresh = await this.fresh(actor);
        this.platform(actorFresh, APPROVE);
        await this.scopes.requireSchool(
          actorFresh.identityId,
          APPROVE,
          schoolId,
        );
        const row = await this.repository.tenant(schoolId, tx);
        if (!row) throw new ApiException(90004);
        if (row.tenant.version !== version) throw new ApiException(90002);
        if (row.tenant.status === "destroyed") throw new ApiException(13006);
        const deliveries = await this.repository.deliveries(schoolId, tx);
        this.requireDestroyable(deliveries, actorFresh.identityId);
        return {
          fresh: actorFresh,
          tenant: row.tenant,
        };
      });
      fresh = checked.fresh;
      tenant = checked.tenant;
      const schemaName = tenant.schemaName;
      if (tenant.datasource === "default") {
        await this.repository.transaction(async (tx) => {
          // 同事务再锁登记并复核版本与交付，防止检查后状态被并发改动。
          const row = await this.repository.tenant(schoolId, tx);
          if (!row) throw new ApiException(90004);
          if (row.tenant.version !== version) throw new ApiException(90002);
          if (row.tenant.status === "destroyed") throw new ApiException(13006);
          const deliveries = await this.repository.deliveries(schoolId, tx);
          this.requireDestroyable(deliveries, fresh.identityId);
          // schema 名已由登记与生成规则双重校验，只允许系统生成值拼接。
          await tx.execute(
            sql.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`),
          );
          const updated = await this.repository.setTenantStatus(tx, {
            schoolId,
            version,
            status: "destroyed",
            actorId: fresh.identityId,
          });
          if (!updated) throw new ApiException(90002);
          await this.repository.audit(tx, {
            id: v7(),
            userId: fresh.userId,
            identityId: fresh.identityId,
            orgId: fresh.orgId,
            schoolId,
            action: "tenant.destroy",
            targetType: "school_tenant",
            targetId: schoolId,
            changes: { status: [row.tenant.status, "destroyed"] },
            ...metadata,
            createdAt: new Date(),
          });
        });
      } else {
        const target = this.sources.get(tenant.datasource).pool;
        await target.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        await this.repository.transaction(async (tx) => {
          await this.repository.lockPolicy(tx);
          const row = await this.repository.tenant(schoolId, tx);
          if (!row) throw new ApiException(90004);
          if (row.tenant.version !== version) throw new ApiException(90002);
          if (row.tenant.status === "destroyed") return;
          const updated = await this.repository.setTenantStatus(tx, {
            schoolId,
            version,
            status: "destroyed",
            actorId: fresh.identityId,
          });
          if (!updated) throw new ApiException(90002);
          await this.repository.audit(tx, {
            id: v7(),
            userId: fresh.userId,
            identityId: fresh.identityId,
            orgId: fresh.orgId,
            schoolId,
            action: "tenant.destroy",
            targetType: "school_tenant",
            targetId: schoolId,
            changes: { status: [row.tenant.status, "destroyed"] },
            ...metadata,
            createdAt: new Date(),
          });
        });
      }
      const finalRow = await this.repository.tenant(schoolId);
      if (!finalRow) throw new ApiException(90004);
      return this.toResponse(finalRow.tenant, finalRow.schoolName, fresh, null);
    } finally {
      try {
        await registry.unlock(schoolId);
      } catch {
        // 连接即将释放，不掩盖业务异常。
      }
      client.release();
    }
  }

  private requireDestroyable(
    deliveries: TenantDeliveryRow[],
    actorIdentityId: string,
  ) {
    const actor = actorIdentityId.toLowerCase();
    const qualified = deliveries.some(
      (row) =>
        row.identityId !== actor &&
        row.createdBy?.toLowerCase() !== actor &&
        row.handledBy?.toLowerCase() !== actor,
    );
    if (!qualified) {
      const own = deliveries.some(
        (row) =>
          row.identityId === actor ||
          row.createdBy?.toLowerCase() === actor ||
          row.handledBy?.toLowerCase() === actor,
      );
      throw new ApiException(own ? 13004 : 13005);
    }
  }

  private async toResponse(
    tenant: TenantRow,
    schoolName: string,
    actor: IdentityContext,
    _unused: null,
  ): Promise<Tenant> {
    const deliveries = await this.repository.deliveries(tenant.schoolId);
    const deliveryConfirmed = deliveries.length > 0;
    const actorId = actor.identityId.toLowerCase();
    const canDestroyForActor = deliveries.some(
      (row) =>
        row.identityId !== actorId &&
        row.createdBy?.toLowerCase() !== actorId &&
        row.handledBy?.toLowerCase() !== actorId,
    );
    const busy = await this.repository.exportBusy(tenant.schoolId);
    const allowed: Tenant["allowedActions"] = [];
    const has = (permission: DeclaredPermissionCode) =>
      actor.identityType === "company" && actor.permissions.has(permission);
    if (
      has(UPDATE) &&
      !busy &&
      tenant.status !== "provisioning" &&
      tenant.status !== "destroyed"
    )
      allowed.push("export");
    if (
      has(UPDATE) &&
      tenant.status !== "archived" &&
      tenant.status !== "destroyed"
    )
      allowed.push("archive");
    if (has(APPROVE) && canDestroyForActor && tenant.status !== "destroyed")
      allowed.push("destroy");
    return tenantSchema.parse({
      schoolId: tenant.schoolId,
      schoolName,
      schemaName: tenant.schemaName,
      datasource: tenant.datasource,
      schemaVersion: tenant.schemaVersion,
      status: tenant.status,
      version: tenant.version,
      deliveryConfirmed,
      allowedActions: allowed,
    });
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
    throw new ServiceUnavailableException("学校服务正在变更，请重试");
  }
}
