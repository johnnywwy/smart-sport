import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  type auditLogs,
  organizations,
  schoolTenants,
} from "../../../schema/public.js";
/** 公开库事务句柄类型（与保留清理仓储同一 Drizzle 推导口径，本模块内自洽声明）。 */
export type FieldEncryptionTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];

/** 一行待扫描密文：主键定位 + 当前密文与版本号，供条件更新乐观比对。 */
export type EncryptedRow = {
  key: string;
  value: string | null;
  version: number;
};

/** 一个可重加密字段在某张表上的描述：主键列、密文列与公共 version 列。 */
export type EncryptedField = {
  name: string;
  table: PgTable;
  key: AnyPgColumn<{ data: string }>;
  cipher: AnyPgColumn<{ data: string | null }>;
  /** Drizzle 属性名（set 时用计算属性写入新密文）。 */
  cipherProp: string;
  version: AnyPgColumn<{ data: number }>;
};

type TableWithDeletedAt = PgTable & { deletedAt: AnyPgColumn };

/**
 * 字段密文扫描与条件更新仓储：只处理未软删除行，按主键升序游标分批。
 * 更新必须WHERE主键+旧密文+旧版本三条件同时命中，任一变化都不会覆盖并发新值。
 */
@Injectable()
export class FieldEncryptionRepository {
  constructor(@Inject(DRIZZLE) private readonly database: NodePgDatabase) {}

  /** 默认（公开库）数据源句柄，供服务对公开库表扫描使用。 */
  db() {
    return this.database;
  }

  transaction<T>(callback: (tx: FieldEncryptionTransaction) => Promise<T>) {
    return this.database.transaction(callback);
  }

  /** 登记为 active 且学校启用的学校清单，与保留清理同一口径。 */
  async activeSchoolIds() {
    const rows = await this.database
      .select({ schoolId: schoolTenants.schoolId })
      .from(schoolTenants)
      .innerJoin(organizations, eq(organizations.id, schoolTenants.schoolId))
      .where(
        and(
          eq(schoolTenants.status, "active"),
          isNull(schoolTenants.deletedAt),
          eq(organizations.type, "school"),
          eq(organizations.status, 1),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(asc(schoolTenants.schoolId));
    return rows.map((row) => row.schoolId);
  }

  /** 按主键游标读取一批非空密文行（软删除行除外）。 */
  async listBatch(
    db: NodePgDatabase,
    field: EncryptedField,
    afterKey: string | null,
    limit: number,
  ): Promise<EncryptedRow[]> {
    const table = field.table as TableWithDeletedAt;
    const rows = await db
      .select({ key: field.key, value: field.cipher, version: field.version })
      .from(field.table)
      .where(
        and(
          isNotNull(field.cipher),
          isNull(table.deletedAt),
          afterKey ? gt(field.key, afterKey) : undefined,
        ),
      )
      .orderBy(asc(field.key))
      .limit(limit);
    return rows.filter((row) => row.key !== null) as EncryptedRow[];
  }

  /**
   * 条件更新一行密文：仅当主键、旧密文与旧版本仍完全一致时写入新密文并递增版本。
   * 返回是否实际更新一行；并发修改导致条件不命中时返回 false，由调用方计数跳过。
   */
  async updateCipher(
    db: NodePgDatabase,
    field: EncryptedField,
    key: string,
    expectedValue: string,
    expectedVersion: number,
    nextValue: string,
  ) {
    const updated = await db
      .update(field.table)
      .set({
        [field.cipherProp]: nextValue,
        version: sql`${field.version} + 1`,
        updatedAt: new Date(),
        updatedBy: null,
      } as never)
      .where(
        and(
          eq(field.key, key),
          eq(field.cipher, expectedValue),
          eq(field.version, expectedVersion),
        ),
      )
      .returning({ key: field.key });
    return updated.length > 0;
  }

  async audit(
    tx: FieldEncryptionTransaction,
    input: typeof auditLogs.$inferInsert,
  ) {
    return auditWriter.write(tx, input);
  }
}
