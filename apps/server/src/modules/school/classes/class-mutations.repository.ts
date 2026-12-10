import { Inject, Injectable } from "@nestjs/common";
import type { CreateClass } from "@smart-sport/contracts";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import {
  classScopeFilter,
  deletedClassScopeFilter,
  type SchoolRowScope,
} from "../../../infra/tenant/scope-filter.js";

export type ClassTransaction = SchoolTransaction;
@Injectable()
export class ClassMutationsRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }
  async target(
    tx: ClassTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    deletedAfter?: Date,
  ) {
    return (
      await tx
        .select()
        .from(school.t.classes)
        .where(
          and(
            eq(school.t.classes.id, id),
            deletedAfter
              ? deletedClassScopeFilter(school, scope, deletedAfter)
              : classScopeFilter(school, scope),
          ),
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
  /** 恢复时父学院与专业必须仍在用，否则归属失效，整体拒绝。 */
  async parentsAlive(
    tx: ClassTransaction,
    school: SchoolDatabase,
    collegeId: string,
    majorId: string,
  ) {
    const collegeOk =
      (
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
      ).length > 0;
    if (!collegeOk) return false;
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
  async restore(
    tx: ClassTransaction,
    school: SchoolDatabase,
    scope: SchoolRowScope,
    id: string,
    version: number,
    identityId: string,
    deletedAfter: Date,
  ) {
    const c = school.t.classes;
    return (
      await tx
        .update(c)
        .set({
          deletedAt: null,
          updatedBy: identityId,
          updatedAt: new Date(),
          version: sql`${c.version}+1`,
        })
        .where(
          and(
            eq(c.id, id),
            eq(c.version, version),
            isNotNull(c.deletedAt),
            gt(c.deletedAt, deletedAfter),
            deletedClassScopeFilter(school, scope, deletedAfter),
          ),
        )
        .returning()
    )[0];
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
    deletedAfter?: Date,
  ) {
    return (
      (
        await tx
          .select({ id: school.t.classes.id })
          .from(school.t.classes)
          .where(
            and(
              eq(school.t.classes.id, id),
              deletedAfter
                ? deletedClassScopeFilter(school, scope, deletedAfter)
                : classScopeFilter(school, scope),
            ),
          )
      ).length > 0
    );
  }
}
