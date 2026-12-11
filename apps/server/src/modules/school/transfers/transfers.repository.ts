import { Inject, Injectable } from "@nestjs/common";
import type { TransferListQuery } from "@smart-sport/contracts";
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
  transferRequests,
} from "../../../schema/public.js";

export type TransferRow = typeof transferRequests.$inferSelect;

const fromSchool = alias(organizations, "from_school");
const toSchool = alias(organizations, "to_school");

@Injectable()
export class TransfersRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }

  async lockById(tx: SchoolTransaction, id: string) {
    return (
      (
        await tx
          .select()
          .from(transferRequests)
          .where(
            and(
              eq(transferRequests.id, id),
              isNull(transferRequests.deletedAt),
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
          .select({ id: transferRequests.id })
          .from(transferRequests)
          .where(
            and(
              eq(transferRequests.idHash, idHash),
              eq(transferRequests.toSchoolId, toSchoolId),
              eq(transferRequests.status, "pending"),
              isNull(transferRequests.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async create(
    tx: SchoolTransaction,
    input: typeof transferRequests.$inferInsert,
  ) {
    const [row] = await tx.insert(transferRequests).values(input).returning();
    if (!row) throw new Error("转学申请创建失败");
    return row;
  }

  decide(
    tx: SchoolTransaction,
    row: TransferRow,
    actorId: string,
    patch: Pick<
      typeof transferRequests.$inferInsert,
      "status" | "decidedBy" | "decidedAt" | "comment"
    >,
  ) {
    return new Repository(tx, transferRequests).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      patch,
    );
  }

  attachTodo(
    tx: SchoolTransaction,
    row: TransferRow,
    todoId: string,
    actorId: string,
  ) {
    return new Repository(tx, transferRequests).updateWithVersion(
      { id: row.id, version: row.version, actorId, scope: sql`true` },
      { todoId },
    );
  }

  /** 有界缓存学校名，列表一次取回两侧名称避免逐行查询。 */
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

  async list(schoolId: string, query: TransferListQuery) {
    const school = schoolId.toLowerCase();
    const filter = and(
      isNull(transferRequests.deletedAt),
      query.direction === "in"
        ? eq(transferRequests.toSchoolId, school)
        : query.direction === "out"
          ? eq(transferRequests.fromSchoolId, school)
          : or(
              eq(transferRequests.toSchoolId, school),
              eq(transferRequests.fromSchoolId, school),
            ),
      query.status ? eq(transferRequests.status, query.status) : undefined,
    );
    return this.sources.get().db.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
      );
      const rows = await tx
        .select({
          row: transferRequests,
          fromSchoolName: fromSchool.name,
          toSchoolName: toSchool.name,
        })
        .from(transferRequests)
        .innerJoin(fromSchool, eq(fromSchool.id, transferRequests.fromSchoolId))
        .innerJoin(toSchool, eq(toSchool.id, transferRequests.toSchoolId))
        .where(filter)
        .orderBy(desc(transferRequests.createdAt), desc(transferRequests.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      const [total] = await tx
        .select({ value: count() })
        .from(transferRequests)
        .where(filter);
      return { items: rows, total: total?.value ?? 0 };
    });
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

  pendingBefore(cutoff: Date) {
    return this.sources
      .get()
      .db.select()
      .from(transferRequests)
      .where(
        and(
          eq(transferRequests.status, "pending"),
          isNull(transferRequests.deletedAt),
          lt(transferRequests.createdAt, cutoff),
        ),
      )
      .orderBy(transferRequests.createdAt, transferRequests.id);
  }
}
