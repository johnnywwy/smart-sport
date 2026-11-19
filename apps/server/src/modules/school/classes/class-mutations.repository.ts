import { Inject, Injectable } from "@nestjs/common";
import type { CreateClass } from "@smart-sport/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DataSourceRegistry } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  classScopeFilter,
  type SchoolRowScope,
} from "../../../infra/tenant/scope-filter.js";
import { type auditLogs, schoolTenants } from "../../../schema/public.js";

export type ClassTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
@Injectable()
export class ClassMutationsRepository {
  constructor(
    @Inject(DataSourceRegistry) private readonly sources: DataSourceRegistry,
  ) {}
  transaction<T>(run: (tx: ClassTransaction) => Promise<T>) {
    return this.sources.get().db.transaction(run);
  }
  /** 与平台权限和租户登记变更共用屏障，拿锁后才重读权限和路由。 */
  async lock(tx: ClassTransaction, schoolId: string) {
    await tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR SHARE`,
    );
    await tx.execute(
      sql`SELECT version FROM public.tenant_registry_revision WHERE singleton=true FOR SHARE`,
    );
    const row = (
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
    return row;
  }
  isLocal(school: SchoolDatabase) {
    return school.db === this.sources.get().db;
  }
  async target(
    tx: ClassTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
  ) {
    return (
      await tx
        .select()
        .from(school.t.classes)
        .where(
          and(eq(school.t.classes.id, id), classScopeFilter(school, scope)),
        )
        .for("update")
    )[0];
  }
  async associations(
    tx: ClassTransaction,
    school: SchoolDatabase,
    collegeId: string,
    majorId: string,
  ) {
    const college = (
      await tx
        .select({ id: school.t.colleges.id })
        .from(school.t.colleges)
        .where(
          and(
            eq(school.t.colleges.id, collegeId),
            isNull(school.t.colleges.deletedAt),
          ),
        )
        .for("share")
    )[0];
    if (!college) return false;
    return (
      (
        await tx
          .select({ id: school.t.majors.id })
          .from(school.t.majors)
          .where(
            and(
              eq(school.t.majors.id, majorId),
              eq(school.t.majors.collegeId, collegeId),
              isNull(school.t.majors.deletedAt),
            ),
          )
          .for("share")
      ).length > 0
    );
  }
  async create(
    tx: ClassTransaction,
    school: SchoolDatabase,
    id: string,
    input: CreateClass,
    identityId: string,
  ) {
    return (
      await tx
        .insert(school.t.classes)
        .values({ ...input, id, createdBy: identityId, updatedBy: identityId })
        .returning()
    )[0];
  }
  async update(
    tx: ClassTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    version: number,
    input: Partial<CreateClass> & { deletedAt?: Date },
    identityId: string,
  ) {
    const c = school.t.classes;
    return (
      await tx
        .update(c)
        .set({
          ...input,
          updatedBy: identityId,
          updatedAt: new Date(),
          version: sql`${c.version}+1`,
        })
        .where(
          and(
            eq(c.id, id),
            eq(c.version, version),
            classScopeFilter(school, scope),
          ),
        )
        .returning()
    )[0];
  }
  async studying(tx: ClassTransaction, school: SchoolDatabase, id: string) {
    return (
      (
        await tx
          .select({ id: school.t.students.id })
          .from(school.t.students)
          .where(
            and(
              eq(school.t.students.classId, id),
              eq(school.t.students.status, "studying"),
              isNull(school.t.students.deletedAt),
            ),
          )
          .limit(1)
      ).length > 0
    );
  }
  async visible(
    tx: ClassTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
  ) {
    return (
      (
        await tx
          .select({ id: school.t.classes.id })
          .from(school.t.classes)
          .where(
            and(eq(school.t.classes.id, id), classScopeFilter(school, scope)),
          )
      ).length > 0
    );
  }
  audit(tx: ClassTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
}
