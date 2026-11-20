import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { DataSourceRegistry } from "../../database/registry.js";
import { type auditLogs, schoolTenants } from "../../schema/public.js";
import { auditWriter } from "../audit/audit-writer.js";
import type { SchoolDatabase } from "./tenant.service.js";
export type SchoolTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
/** 学校写入与平台鉴权、路由变更共享屏障；审计与默认学校库必须同事务。 */
export class SchoolWriteRepository {
  constructor(protected readonly sources: DataSourceRegistry) {}
  transaction<T>(run: (tx: SchoolTransaction) => Promise<T>) {
    return this.sources.get().db.transaction(run);
  }
  async lock(tx: SchoolTransaction, schoolId: string) {
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR SHARE`,
    );
    await tx.execute(
      sql`SELECT version FROM public.tenant_registry_revision WHERE singleton=true FOR SHARE`,
    );
    return (
      await tx
        .select()
        .from(schoolTenants)
        .where(
          and(
            eq(schoolTenants.schoolId, schoolId),
            isNull(schoolTenants.deletedAt),
          ),
        )
    )[0];
  }
  isLocal(school: SchoolDatabase) {
    return school.db === this.sources.get().db;
  }
  audit(tx: SchoolTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
}
