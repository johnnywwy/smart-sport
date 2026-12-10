import { Inject, Injectable } from "@nestjs/common";
import type { PromotionTransferListQuery } from "@smart-sport/contracts";
import { and, count, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { DataSourceRegistry } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import {
  academicYears,
  identities,
  organizations,
  promotionTransfers,
} from "../../../schema/public.js";

export type PromotionTransferRow = typeof promotionTransfers.$inferSelect;

const fromSchool = alias(organizations, "promo_from_school");
const toSchool = alias(organizations, "promo_to_school");

/**
 * 毕业升学转入持久化：公共库保存待确认记录与双方学校名，确认建档在学校库
 * 由服务层同一事务完成。列表按当前学校方向合并展示，避免目标校与原校各看一份。
 */
@Injectable()
export class PromotionTransfersRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async lockById(tx: SchoolTransaction, id: string) {
    return (
      (
        await tx
          .select()
          .from(promotionTransfers)
          .where(
            and(
              eq(promotionTransfers.id, id),
              isNull(promotionTransfers.deletedAt),
            ),
          )
          .for("update")
      )[0] ?? null
    );
  }

  async pendingByHash(
    tx: SchoolTransaction,
    idHash: string,
    toSchoolId: string,
  ) {
    return (
      (
        await tx
          .select({ id: promotionTransfers.id })
          .from(promotionTransfers)
          .where(
            and(
              eq(promotionTransfers.idHash, idHash),
              eq(promotionTransfers.toSchoolId, toSchoolId),
              eq(promotionTransfers.status, "pending"),
              isNull(promotionTransfers.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async create(
    tx: SchoolTransaction,
    input: typeof promotionTransfers.$inferInsert,
  ) {
    const [row] = await tx.insert(promotionTransfers).values(input).returning();
    if (!row) throw new Error("升学转入记录创建失败");
    return row;
  }

  decide(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
    actorId: string,
    patch: Pick<
      typeof promotionTransfers.$inferInsert,
      "status" | "decidedBy" | "decidedAt" | "comment" | "classId" | "studentNo"
    >,
  ) {
    return new Repository(tx, promotionTransfers).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      patch,
    );
  }

  attachTodo(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
    todoId: string,
    actorId: string,
  ) {
    return new Repository(tx, promotionTransfers).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      { todoId },
    );
  }

  async names(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const rows = await this.sources
      .get()
      .db.select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(
        and(
          sql`${organizations.id} = ANY(${sql.param(ids)}::uuid[])`,
          isNull(organizations.deletedAt),
        ),
      );
    return new Map(rows.map((row) => [row.id.toLowerCase(), row.name]));
  }

  async list(schoolId: string, query: PromotionTransferListQuery) {
    const school = schoolId.toLowerCase();
    const filter = and(
      isNull(promotionTransfers.deletedAt),
      query.direction === "in"
        ? eq(promotionTransfers.toSchoolId, school)
        : query.direction === "out"
          ? eq(promotionTransfers.fromSchoolId, school)
          : or(
              eq(promotionTransfers.toSchoolId, school),
              eq(promotionTransfers.fromSchoolId, school),
            ),
      query.status ? eq(promotionTransfers.status, query.status) : undefined,
    );
    return this.sources.get().db.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
      );
      const rows = await tx
        .select({
          row: promotionTransfers,
          fromSchoolName: fromSchool.name,
          toSchoolName: toSchool.name,
        })
        .from(promotionTransfers)
        .innerJoin(
          fromSchool,
          eq(fromSchool.id, promotionTransfers.fromSchoolId),
        )
        .innerJoin(toSchool, eq(toSchool.id, promotionTransfers.toSchoolId))
        .where(filter)
        .orderBy(
          desc(promotionTransfers.createdAt),
          desc(promotionTransfers.id),
        )
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      const [total] = await tx
        .select({ value: count() })
        .from(promotionTransfers)
        .where(filter);
      return { items: rows, total: total?.value ?? 0 };
    });
  }

  /** 只读当前学年（独立数据源两阶段预检用）。 */
  async currentAcademicYearId() {
    return (
      (
        await this.sources
          .get()
          .db.select({ id: academicYears.id })
          .from(academicYears)
          .where(
            and(
              eq(academicYears.isCurrent, true),
              isNull(academicYears.deletedAt),
            ),
          )
          .limit(1)
      )[0]?.id ?? null
    );
  }

  async currentAcademicYear(tx: SchoolTransaction) {
    return (
      (
        await tx
          .select({ id: academicYears.id })
          .from(academicYears)
          .where(
            and(
              eq(academicYears.isCurrent, true),
              isNull(academicYears.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async ownerUserId(tx: SchoolTransaction, identityId: string) {
    return (
      (
        await tx
          .select({ userId: identities.userId })
          .from(identities)
          .where(
            and(eq(identities.id, identityId), isNull(identities.deletedAt)),
          )
          .limit(1)
      )[0]?.userId ?? null
    );
  }

  /** 本次升级生成的全部转入记录（撤回时逐条取消未确认的）。 */
  async byRollover(tx: SchoolTransaction, rolloverId: string) {
    return tx
      .select()
      .from(promotionTransfers)
      .where(
        and(
          eq(promotionTransfers.rolloverId, rolloverId),
          isNull(promotionTransfers.deletedAt),
        ),
      )
      .for("update");
  }

  pendingBefore(cutoff: Date) {
    return this.sources
      .get()
      .db.select()
      .from(promotionTransfers)
      .where(
        and(
          eq(promotionTransfers.status, "pending"),
          isNull(promotionTransfers.deletedAt),
          lt(promotionTransfers.createdAt, cutoff),
        ),
      )
      .orderBy(promotionTransfers.createdAt, promotionTransfers.id);
  }

  /** 7 天提醒对象：原学校中当前具备转学审核权限的成员身份。 */
  async approverIdentities(orgId: string) {
    const rows = await this.sources.get().db.execute(sql`
      SELECT DISTINCT i.id AS identity_id, i.user_id
      FROM public.identities i
      JOIN public.identity_roles ir ON ir.identity_id = i.id
      JOIN public.roles r
        ON r.id = ir.role_id AND r.status = 1 AND r.deleted_at IS NULL
      JOIN public.role_grants g
        ON g.role_id = r.id AND g.app_code = 'school' AND g.feature_code = 'transfer'
      WHERE i.org_id = ${orgId}
        AND i.status = 1
        AND i.deleted_at IS NULL
        AND (
          g.level = 'manage'
          OR (g.level = 'custom' AND g.actions @> ARRAY['approve']::text[])
        )
    `);
    return rows.rows.map((row) => ({
      identityId: String(row.identity_id),
      userId: String(row.user_id),
    }));
  }
}
