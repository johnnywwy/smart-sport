import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import { featureToggles, organizations } from "../../../schema/public.js";

export type FeatureToggleRow = typeof featureToggles.$inferSelect;

@Injectable()
export class FeatureTogglesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(run: (tx: SchoolTransaction) => Promise<T>) {
    return this.db.transaction(run);
  }

  list() {
    return this.db
      .select()
      .from(featureToggles)
      .where(isNull(featureToggles.deletedAt))
      .orderBy(
        asc(featureToggles.scope),
        asc(featureToggles.appCode),
        asc(featureToggles.featureCode),
        asc(featureToggles.targetId),
      );
  }

  /**
   * 按最具体层级优先解析：组织行（orgId）> 学校行（schoolId）> 全局行；无行默认开启。
   * orgId 与 schoolId 相同时组织行即该组织行，不重复。
   */
  async effective(
    appCode: string,
    featureCode: string,
    orgId?: string | null,
    schoolId?: string | null,
  ) {
    const rows = await this.db
      .select()
      .from(featureToggles)
      .where(
        and(
          eq(featureToggles.appCode, appCode),
          eq(featureToggles.featureCode, featureCode),
          isNull(featureToggles.deletedAt),
        ),
      );
    const byScope = new Map(
      rows.map((r) => [`${r.scope}:${r.targetId ?? ""}`, r]),
    );
    if (orgId) {
      const org = byScope.get(`org:${orgId}`);
      if (org) return org;
    }
    const schoolTarget = schoolId ?? orgId;
    if (schoolTarget) {
      const school = byScope.get(`school:${schoolTarget}`);
      if (school) return school;
    }
    return byScope.get("global:") ?? null;
  }

  async allForOrg(orgId: string) {
    return this.db
      .select()
      .from(featureToggles)
      .where(
        and(
          isNull(featureToggles.deletedAt),
          sql`(${featureToggles.scope} = 'global' AND ${featureToggles.targetId} IS NULL)
            OR ${featureToggles.targetId} = ${orgId}::uuid`,
        ),
      );
  }

  async byId(id: string, tx?: SchoolTransaction) {
    const db = tx ?? this.db;
    return (
      (
        await db
          .select()
          .from(featureToggles)
          .where(
            and(eq(featureToggles.id, id), isNull(featureToggles.deletedAt)),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async byScope(
    scope: FeatureToggleRow["scope"],
    targetId: string | null,
    appCode: string,
    featureCode: string,
    tx?: SchoolTransaction,
  ) {
    const db = tx ?? this.db;
    return (
      (
        await db
          .select()
          .from(featureToggles)
          .where(
            and(
              eq(featureToggles.scope, scope),
              targetId
                ? eq(featureToggles.targetId, targetId)
                : isNull(featureToggles.targetId),
              eq(featureToggles.appCode, appCode),
              eq(featureToggles.featureCode, featureCode),
              isNull(featureToggles.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  async orgExists(id: string) {
    return (
      (
        await this.db
          .select({ id: organizations.id })
          .from(organizations)
          .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)))
          .limit(1)
      )[0] ?? null
    );
  }

  async insert(
    tx: SchoolTransaction,
    values: typeof featureToggles.$inferInsert,
  ) {
    return (
      (await tx.insert(featureToggles).values(values).returning())[0] ?? null
    );
  }

  update(
    tx: SchoolTransaction,
    id: string,
    version: number,
    actorId: string,
    patch: Partial<typeof featureToggles.$inferInsert>,
  ) {
    return new Repository(tx, featureToggles).updateWithVersion(
      { id, version, actorId, scope: sql`true` },
      patch,
    );
  }

  softDelete(
    tx: SchoolTransaction,
    id: string,
    version: number,
    actorId: string,
  ) {
    return new Repository(tx, featureToggles).softDeleteWithVersion({
      id,
      version,
      actorId,
      scope: sql`true`,
    });
  }
}
