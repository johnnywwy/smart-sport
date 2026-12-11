import { Inject, Injectable } from "@nestjs/common";
import type { OutboxReference } from "@smart-sport/contracts";
import type pg from "pg";
import { v7 } from "uuid";
import { DataSourceRegistry } from "../../../database/registry.js";
import {
  assertSchoolSchemaName,
  schoolSchemaName,
} from "../../../infra/tenant/index.js";
import { FilesService } from "../../foundation/files/index.js";
import {
  OutboxConsumerService,
  type OutboxEvent,
} from "../../foundation/outbox/index.js";
import { TaskExecutionService } from "../../foundation/tasks/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { ScopeService } from "../scope/index.js";
import {
  type TenantExportRequestRow,
  TenantsRepository,
} from "./tenants.repository.js";
import { SCHOOL_TABLES } from "./tenants.service.js";
import { buildZip } from "./zip-writer.js";

const UPDATE = "platform:subscription:update";
const APPROVE = "platform:subscription:approve";

/**
 * 学校库全量导出的 worker 执行器：按登记表白名单逐表导出 JSON，
 * 生成压缩包并在完成事务里创建交付确认待办，发起人不能自审。
 */
@Injectable()
export class TenantsExecutionService {
  constructor(
    @Inject(TenantsRepository) private readonly repository: TenantsRepository,
    @Inject(TaskExecutionService) private readonly tasks: TaskExecutionService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(ScopeService) private readonly scopes: ScopeService,
  ) {}

  async execute(reference: OutboxReference) {
    if (reference.datasource !== "default") throw new Error("导出事件来源无效");
    const event = await this.consumer.read(
      "tenant.export.requested",
      reference,
    );
    const requestId = event.payload.recordId;
    let outcome: "done" | "failed" | "skipped" = "skipped";
    try {
      const claim = await this.claim(requestId);
      if (claim) {
        const succeeded = await this.run(claim.request);
        outcome = succeeded ? "done" : "failed";
      }
    } catch {
      // 驱动异常与敏感内容不进入任务、导出请求或队列错误。
      outcome = "failed";
    }
    if (outcome === "skipped") return { skipped: true };
    return this.settle(reference, event, requestId, outcome);
  }

  private async claim(requestId: string) {
    const request = await this.repository.exportById(requestId);
    if (!request || request.status === "done") return null;
    const task = await this.tasks.checkpoint(request.taskId);
    if (task.status === "cancelled" || task.status === "succeeded") return null;
    if (task.status === "queued")
      await this.tasks.transition(task.id, task.version, { action: "start" });
    return { request };
  }

  private async run(request: TenantExportRequestRow) {
    const actor = await this.contexts.load(request.identityId, "admin");
    if (actor.identityType !== "company" || !actor.permissions.has(UPDATE))
      throw new Error("学校库导出权限已变化");
    await this.scopes.requireSchool(actor.identityId, UPDATE, request.schoolId);
    const tenant = await this.repository.tenant(request.schoolId);
    if (!tenant) throw new Error("学校库登记不存在");
    if (
      tenant.tenant.status === "provisioning" ||
      tenant.tenant.status === "destroyed"
    )
      throw new Error("学校库状态不允许导出");
    const exportedAt = new Date();
    const { tables, totalRows } = await this.dumpSchool(
      tenant.tenant.datasource,
      tenant.tenant.schemaName,
      request.schoolId,
    );
    const manifest = {
      formatVersion: 1,
      exportedAt: exportedAt.toISOString(),
      schoolId: request.schoolId,
      schoolName: tenant.schoolName,
      schemaName: tenant.tenant.schemaName,
      datasource: tenant.tenant.datasource,
      schemaVersion: tenant.tenant.schemaVersion,
      tenantStatus: tenant.tenant.status,
      exportedBy: request.identityId,
      tables: Object.fromEntries(
        Object.entries(tables).map(([name, rows]) => [name, rows.length]),
      ),
      totalRows,
    };
    const entries = [
      {
        name: "manifest.json",
        content: `${JSON.stringify(manifest, null, 2)}\n`,
        date: exportedAt,
      },
      ...Object.entries(tables).map(([name, rows]) => ({
        name: `tables/${name}.json`,
        content: `${JSON.stringify(rows)}\n`,
        date: exportedAt,
      })),
    ];
    const buffer = buildZip(entries);
    const task = await this.tasks.checkpoint(request.taskId);
    const stored = await this.files.storeGenerated(actor, null, {
      filename: `school-${request.schoolId}-${task.no}.zip`,
      contentType: "application/zip",
      buffer,
      purpose: "tenant-export",
    });
    await this.complete(request, actor, {
      fileId: stored.id,
      rowCount: totalRows,
      schoolName: tenant.schoolName,
    });
    return true;
  }

  private async dumpSchool(
    datasource: string,
    schemaName: string,
    schoolId: string,
  ) {
    assertSchoolSchemaName(schemaName);
    if (schemaName !== schoolSchemaName(schoolId))
      throw new Error("学校库名称与学校不匹配");
    const pool: pg.Pool = this.sources.get(datasource).pool;
    const tables: Record<string, Record<string, unknown>[]> = {};
    let totalRows = 0;
    for (const table of SCHOOL_TABLES) {
      const orderBy = table === "_migrations" ? "version" : "id";
      const result = await pool.query<Record<string, unknown>>(
        `SELECT to_jsonb(t.*) AS row_data FROM "${schemaName}"."${table}" t ORDER BY t.${orderBy}`,
      );
      const rows = result.rows.map(
        (row) => row.row_data as Record<string, unknown>,
      );
      tables[table] = rows;
      totalRows += rows.length;
    }
    return { tables, totalRows };
  }

  private complete(
    request: TenantExportRequestRow,
    actor: IdentityContext,
    result: { fileId: string; rowCount: number; schoolName: string },
  ) {
    return this.repository.transaction(async (tx) => {
      const task = await this.tasks.checkpoint(request.taskId, tx);
      if (task.status !== "running") throw new Error("导出任务状态不一致");
      const finished = await this.tasks.transition(
        task.id,
        task.version,
        {
          action: "finish",
          status: "succeeded",
          summary: {
            total: result.rowCount,
            processed: result.rowCount,
            succeeded: result.rowCount,
            failed: 0,
            skipped: 0,
          },
        },
        tx,
      );
      await this.tasks.attachResultFile(
        task.id,
        finished.version,
        result.fileId,
        tx,
      );
      const todo = await this.todos.create(actor, tx, {
        type: "tenant_delivery_confirm",
        title: `学校库导出交付确认：${result.schoolName}`,
        assigneeOrgId: actor.orgId,
        requiredPermission: APPROVE,
        refType: "tenant_export_request",
        refId: request.id,
        payload: {
          schoolId: request.schoolId,
          schoolName: result.schoolName,
          fileId: result.fileId,
          rowCount: result.rowCount,
        },
      });
      const saved = await this.repository.finishExport(tx, {
        id: request.id,
        version: request.version,
        status: "done",
        fileId: result.fileId,
        rowCount: result.rowCount,
        deliveryTodoId: todo.id,
        updatedBy: request.identityId,
      });
      if (!saved) throw new Error("导出请求状态已变化");
      await this.repository.audit(tx, {
        id: v7(),
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: request.schoolId,
        action: "tenant.export.done",
        targetType: "school_tenant",
        targetId: request.schoolId,
        changes: {
          requestId: request.id,
          fileId: result.fileId,
          rowCount: result.rowCount,
          deliveryTodoId: todo.id,
        },
        ip: "export",
        userAgent: "export",
        traceId: v7(),
        createdAt: new Date(),
      });
    });
  }

  private settle(
    reference: OutboxReference,
    event: OutboxEvent,
    requestId: string,
    outcome: "done" | "failed",
  ) {
    return this.consumer.consume(
      "default",
      "tenant.export.finish",
      event.topic,
      reference,
      async (tx) => {
        const request = await this.repository.lockExport(tx, requestId);
        if (!request || request.status === "done") return { skipped: true };
        if (outcome === "done") return { done: true };
        const task = await this.tasks.checkpoint(request.taskId, tx);
        if (task.status === "running" || task.status === "queued")
          await this.tasks.transition(
            task.id,
            task.version,
            { action: "fail" },
            tx,
          );
        await this.repository.finishExport(tx, {
          id: request.id,
          version: request.version,
          status: "failed",
          fileId: null,
          rowCount: 0,
          deliveryTodoId: null,
          updatedBy: request.identityId,
        });
        return { failed: true };
      },
    );
  }
}
