import { Inject, Injectable } from "@nestjs/common";
import type {
  SubscriptionRequestQuery,
  SubscriptionRequestStatus,
} from "@smart-sport/contracts";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  type auditLogs,
  identities,
  onboardingDrafts,
  organizations,
  schoolSubscriptionRequests,
  users,
} from "../../../schema/public.js";
import type { SubscriptionTransaction } from "./subscription.repository.js";

export type SubscriptionRequestTransaction = SubscriptionTransaction;
export type SubscriptionRequestRow =
  typeof schoolSubscriptionRequests.$inferSelect;
export type OnboardingDraftRow = typeof onboardingDrafts.$inferSelect;

@Injectable()
export class SubscriptionRequestsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}
  transaction<T>(run: (tx: SubscriptionRequestTransaction) => Promise<T>) {
    return this.db.transaction(run);
  }
  lockPolicy(tx: SubscriptionRequestTransaction) {
    return tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR UPDATE`,
    );
  }
  /** 同一学校的申请、开通与变更按组织行串行，避免并发审核互相覆盖。 */
  lockSchool(tx: SubscriptionRequestTransaction, schoolId: string) {
    return tx.execute(
      sql`SELECT id FROM public.orgs WHERE id=${schoolId}::uuid AND deleted_at IS NULL FOR UPDATE`,
    );
  }
  async school(
    id: string,
    db: NodePgDatabase | SubscriptionRequestTransaction = this.db,
  ) {
    return (
      await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(
          and(
            eq(organizations.id, id),
            eq(organizations.type, "school"),
            isNull(organizations.deletedAt),
          ),
        )
    )[0];
  }
  async findById(
    tx: SubscriptionRequestTransaction,
    id: string,
  ): Promise<SubscriptionRequestRow | null> {
    return (
      (
        await tx
          .select()
          .from(schoolSubscriptionRequests)
          .where(
            and(
              eq(schoolSubscriptionRequests.id, id),
              isNull(schoolSubscriptionRequests.deletedAt),
            ),
          )
          .for("update")
      )[0] ?? null
    );
  }
  async pending(
    tx: SubscriptionRequestTransaction,
    schoolId: string,
  ): Promise<SubscriptionRequestRow | null> {
    return (
      (
        await tx
          .select()
          .from(schoolSubscriptionRequests)
          .where(
            and(
              eq(schoolSubscriptionRequests.schoolId, schoolId),
              eq(schoolSubscriptionRequests.status, "pending"),
              isNull(schoolSubscriptionRequests.deletedAt),
            ),
          )
      )[0] ?? null
    );
  }
  async create(
    tx: SubscriptionRequestTransaction,
    input: typeof schoolSubscriptionRequests.$inferInsert,
  ) {
    const row = (
      await tx.insert(schoolSubscriptionRequests).values(input).returning()
    )[0];
    if (!row) throw new Error("服务申请写入失败");
    return row;
  }
  async attachTodo(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    todoId: string,
    actorId: string | null,
  ) {
    return (
      (
        await tx
          .update(schoolSubscriptionRequests)
          .set({
            todoId,
            updatedBy: actorId,
            updatedAt: new Date(),
            version: sql`${schoolSubscriptionRequests.version}+1`,
          })
          .where(
            and(
              eq(schoolSubscriptionRequests.id, row.id),
              eq(schoolSubscriptionRequests.version, row.version),
              isNull(schoolSubscriptionRequests.deletedAt),
            ),
          )
          .returning()
      )[0] ?? null
    );
  }
  async decide(
    tx: SubscriptionRequestTransaction,
    row: SubscriptionRequestRow,
    input: {
      status: SubscriptionRequestStatus;
      decidedBy: string;
      decidedAt: Date;
      comment: string | null;
    },
  ) {
    return (
      (
        await tx
          .update(schoolSubscriptionRequests)
          .set({
            status: input.status,
            decidedBy: input.decidedBy,
            decidedAt: input.decidedAt,
            comment: input.comment,
            updatedBy: input.decidedBy,
            updatedAt: input.decidedAt,
            version: sql`${schoolSubscriptionRequests.version}+1`,
          })
          .where(
            and(
              eq(schoolSubscriptionRequests.id, row.id),
              eq(schoolSubscriptionRequests.version, row.version),
              eq(schoolSubscriptionRequests.status, "pending"),
              isNull(schoolSubscriptionRequests.deletedAt),
            ),
          )
          .returning()
      )[0] ?? null
    );
  }
  async list(schoolId: string, query: SubscriptionRequestQuery) {
    const where = and(
      eq(schoolSubscriptionRequests.schoolId, schoolId),
      isNull(schoolSubscriptionRequests.deletedAt),
      query.status
        ? eq(schoolSubscriptionRequests.status, query.status)
        : undefined,
      query.type ? eq(schoolSubscriptionRequests.type, query.type) : undefined,
    );
    const rows = await this.db
      .select()
      .from(schoolSubscriptionRequests)
      .where(where)
      .orderBy(
        desc(schoolSubscriptionRequests.createdAt),
        desc(schoolSubscriptionRequests.id),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const [count] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schoolSubscriptionRequests)
      .where(where);
    return { rows, total: count?.total ?? 0 };
  }
  async identityName(
    id: string,
    db: NodePgDatabase | SubscriptionRequestTransaction = this.db,
  ) {
    return (
      await db
        .select({ name: users.realName })
        .from(identities)
        .innerJoin(users, eq(users.id, identities.userId))
        .where(and(eq(identities.id, id), isNull(identities.deletedAt)))
    )[0]?.name;
  }
  /** 通知发起人时需要账号，不是身份；失效身份直接跳过，不阻塞业务结果。 */
  async ownerUserId(tx: SubscriptionRequestTransaction, identityId: string) {
    return (
      await tx
        .select({ userId: identities.userId })
        .from(identities)
        .where(
          and(
            eq(identities.id, identityId),
            isNull(identities.deletedAt),
            eq(identities.status, 1),
          ),
        )
    )[0]?.userId;
  }
  /** 订阅审核过渡直接按关联草稿 id 定位并更新，不跨模块引用向导仓储。 */
  async findDraftForReview(tx: SubscriptionRequestTransaction, id: string) {
    const rows = await tx
      .select()
      .from(onboardingDrafts)
      .where(eq(onboardingDrafts.id, id))
      .for("update");
    return rows[0];
  }
  async saveDraftForReview(
    tx: SubscriptionRequestTransaction,
    row: OnboardingDraftRow,
    changes: Partial<
      Pick<
        OnboardingDraftRow,
        "step" | "status" | "taskId" | "provisionEventId" | "reviewError"
      >
    >,
    actorId: string,
  ) {
    return new Repository(tx, onboardingDrafts).updateWithVersion(
      {
        id: row.id,
        version: row.version,
        actorId,
        scope: eq(onboardingDrafts.id, row.id),
      },
      changes,
    );
  }

  audit(
    tx: SubscriptionRequestTransaction,
    input: typeof auditLogs.$inferInsert,
  ) {
    return auditWriter.write(tx, input);
  }
}
