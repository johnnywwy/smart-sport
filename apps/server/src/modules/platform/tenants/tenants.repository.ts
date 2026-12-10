import { Inject, Injectable } from "@nestjs/common";
import type { TenantStatus } from "@smart-sport/contracts";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  files,
  organizations,
  schoolTenants,
  tenantExportRequests,
  todos,
} from "../../../schema/public.js";

export type TenantTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type TenantRow = typeof schoolTenants.$inferSelect;
export type TenantExportRequestRow = typeof tenantExportRequests.$inferSelect;
export type TenantDeliveryRow = {
  requestId: string;
  identityId: string;
  createdBy: string | null;
  handledBy: string | null;
  todoStatus: string;
};

@Injectable()
export class TenantsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(callback: (tx: TenantTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  lockPolicy(tx: TenantTransaction) {
    return tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR UPDATE`,
    );
  }

  /** 学校登记与学校名同查；组织停用或删除时视为不存在。 */
  async tenant(
    schoolId: string,
    db: NodePgDatabase | TenantTransaction = this.db,
  ) {
    const [row] = await db
      .select({ tenant: schoolTenants, schoolName: organizations.name })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(
        and(
          eq(schoolTenants.schoolId, schoolId),
          isNull(schoolTenants.deletedAt),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .for("update", { of: schoolTenants });
    return row;
  }

  async list(
    schoolIds: string[] | null,
    status: TenantStatus | undefined,
    page: number,
    pageSize: number,
  ) {
    const where = and(
      isNull(schoolTenants.deletedAt),
      eq(organizations.type, "school"),
      eq(organizations.status, 1),
      isNull(organizations.deletedAt),
      schoolIds === null
        ? undefined
        : schoolIds.length
          ? inArray(schoolTenants.schoolId, schoolIds)
          : sql`false`,
      status ? eq(schoolTenants.status, status) : undefined,
    );
    const rows = await this.db
      .select({ tenant: schoolTenants, schoolName: organizations.name })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(where)
      .orderBy(asc(schoolTenants.schoolId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [total] = await this.db
      .select({ value: count() })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(where);
    return { rows, total: total?.value ?? 0 };
  }

  /** 交付确认只认已完成导出且待办已批准、文件仍在有效期内的一行。 */
  async deliveries(
    schoolId: string,
    db: NodePgDatabase | TenantTransaction = this.db,
  ): Promise<TenantDeliveryRow[]> {
    const rows = await db
      .select({
        requestId: tenantExportRequests.id,
        identityId: tenantExportRequests.identityId,
        createdBy: todos.createdBy,
        handledBy: todos.handledBy,
        todoStatus: todos.status,
      })
      .from(tenantExportRequests)
      .innerJoin(files, eq(files.id, tenantExportRequests.fileId))
      .innerJoin(todos, eq(todos.id, tenantExportRequests.deliveryTodoId))
      .where(
        and(
          eq(tenantExportRequests.schoolId, schoolId),
          eq(tenantExportRequests.status, "done"),
          eq(todos.status, "approved"),
          isNull(tenantExportRequests.deletedAt),
          isNull(files.deletedAt),
          sql`${files.expiresAt} > clock_timestamp()`,
        ),
      )
      .orderBy(desc(tenantExportRequests.createdAt));
    return rows.map((row) => ({
      requestId: row.requestId.toLowerCase(),
      identityId: row.identityId.toLowerCase(),
      createdBy: row.createdBy?.toLowerCase() ?? null,
      handledBy: row.handledBy?.toLowerCase() ?? null,
      todoStatus: row.todoStatus,
    }));
  }

  async pendingExport(schoolId: string, tx: TenantTransaction) {
    const [row] = await tx
      .select({ id: tenantExportRequests.id })
      .from(tenantExportRequests)
      .where(
        and(
          eq(tenantExportRequests.schoolId, schoolId),
          inArray(tenantExportRequests.status, ["queued", "running"]),
          isNull(tenantExportRequests.deletedAt),
        ),
      )
      .limit(1);
    return row;
  }

  async exportBusy(schoolId: string) {
    const [row] = await this.db
      .select({ id: tenantExportRequests.id })
      .from(tenantExportRequests)
      .where(
        and(
          eq(tenantExportRequests.schoolId, schoolId),
          inArray(tenantExportRequests.status, ["queued", "running"]),
          isNull(tenantExportRequests.deletedAt),
        ),
      )
      .limit(1);
    return row;
  }

  async createExportRequest(
    tx: TenantTransaction,
    input: typeof tenantExportRequests.$inferInsert,
  ) {
    const [row] = await tx
      .insert(tenantExportRequests)
      .values(input)
      .returning();
    if (!row) throw new Error("学校库导出登记失败");
    return row;
  }

  async exportById(id: string) {
    const [row] = await this.db
      .select()
      .from(tenantExportRequests)
      .where(
        and(
          eq(tenantExportRequests.id, id),
          isNull(tenantExportRequests.deletedAt),
        ),
      );
    return row;
  }

  async lockExport(tx: TenantTransaction, id: string) {
    const [row] = await tx
      .select()
      .from(tenantExportRequests)
      .where(
        and(
          eq(tenantExportRequests.id, id),
          isNull(tenantExportRequests.deletedAt),
        ),
      )
      .for("update");
    return row;
  }

  async finishExport(
    tx: TenantTransaction,
    params: {
      id: string;
      version: number;
      status: "done" | "failed";
      fileId: string | null;
      rowCount: number;
      deliveryTodoId: string | null;
      updatedBy: string;
    },
  ) {
    const [row] = await tx
      .update(tenantExportRequests)
      .set({
        status: params.status,
        fileId: params.fileId,
        rowCount: params.rowCount,
        deliveryTodoId: params.deliveryTodoId,
        updatedBy: params.updatedBy,
        updatedAt: new Date(),
        version: sql`${tenantExportRequests.version} + 1`,
      })
      .where(
        and(
          eq(tenantExportRequests.id, params.id),
          eq(tenantExportRequests.version, params.version),
          isNull(tenantExportRequests.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  async setTenantStatus(
    tx: TenantTransaction,
    params: {
      schoolId: string;
      version: number;
      status: TenantStatus;
      actorId: string;
    },
  ) {
    const [row] = await tx
      .update(schoolTenants)
      .set({
        status: params.status,
        updatedBy: params.actorId,
        updatedAt: new Date(),
        version: sql`${schoolTenants.version} + 1`,
      })
      .where(
        and(
          eq(schoolTenants.schoolId, params.schoolId),
          eq(schoolTenants.version, params.version),
          isNull(schoolTenants.deletedAt),
        ),
      )
      .returning();
    return row;
  }

  audit(tx: TenantTransaction, input: Parameters<typeof auditWriter.write>[1]) {
    return auditWriter.write(tx, input);
  }
}
