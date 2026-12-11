import { Inject, Injectable } from "@nestjs/common";
import type { OutboxEventInput } from "@smart-sport/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  type auditLogs,
  identities,
  onboardingDrafts,
  schoolTenants,
} from "../../../schema/public.js";

type ProvisionEvent = OutboxEventInput & {
  id: string;
  createdBy: string | null;
};

import type {
  OnboardingRow,
  OnboardingTransaction,
} from "./onboarding.repository.js";

@Injectable()
export class OnboardingExecutionRepository extends Repository<
  typeof onboardingDrafts
> {
  constructor(
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
  ) {
    super(sources.get().db, onboardingDrafts);
  }
  transaction<T>(run: (tx: OnboardingTransaction) => Promise<T>) {
    return this.sources.get().db.transaction(run);
  }
  async lockPolicy(tx: OnboardingTransaction) {
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR UPDATE`,
    );
  }
  /** 会话锁覆盖DDL前后两次提交；try锁避免重复消费者耗尽连接池。 */
  async exclusive<T>(id: string, run: () => Promise<T>) {
    const client = await this.sources.get().pool.connect();
    let acquired = false,
      broken = false;
    try {
      const result = await client.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_lock(1936749170,hashtext($1)) AS locked",
        [id],
      );
      acquired = result.rows[0]?.locked === true;
      if (!acquired) throw new Error("开通执行正在处理，请稍后重试");
      return await run();
    } finally {
      if (acquired) {
        try {
          await client.query(
            "SELECT pg_advisory_unlock(1936749170,hashtext($1))",
            [id],
          );
        } catch {
          broken = true;
        }
      }
      client.release(broken);
    }
  }
  async find(tx: OnboardingTransaction, event: ProvisionEvent) {
    const [row] = await tx
      .select()
      .from(onboardingDrafts)
      .where(
        and(
          eq(onboardingDrafts.id, event.payload.recordId),
          eq(onboardingDrafts.provisionEventId, event.id),
          eq(onboardingDrafts.schoolId, event.schoolId ?? ""),
          event.createdBy
            ? eq(onboardingDrafts.createdBy, event.createdBy)
            : sql`false`,
          isNull(onboardingDrafts.deletedAt),
        ),
      )
      .for("update");
    return row;
  }
  async actor(tx: OnboardingTransaction, row: OnboardingRow) {
    if (!row.createdBy) return undefined;
    return (
      await tx
        .select({
          userId: identities.userId,
          identityId: identities.id,
          orgId: identities.orgId,
        })
        .from(identities)
        .where(
          and(
            eq(identities.id, row.createdBy),
            eq(identities.orgId, row.orgId),
            eq(identities.type, "company"),
          ),
        )
    )[0];
  }
  async tenant(tx: OnboardingTransaction, schoolId: string) {
    return (
      await tx
        .select({ status: schoolTenants.status })
        .from(schoolTenants)
        .where(
          and(
            eq(schoolTenants.schoolId, schoolId),
            isNull(schoolTenants.deletedAt),
          ),
        )
    )[0];
  }
  save(
    tx: OnboardingTransaction,
    row: OnboardingRow,
    status: OnboardingRow["status"],
    step: number,
  ) {
    return new Repository(tx, onboardingDrafts).updateWithVersion(
      {
        id: row.id,
        version: row.version,
        actorId: row.createdBy,
        scope: eq(
          onboardingDrafts.provisionEventId,
          row.provisionEventId ?? "",
        ),
      },
      { status, step },
    );
  }
  audit(tx: OnboardingTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
}
