import { Inject, Injectable } from "@nestjs/common";
import type {
  CreateCollege,
  CreateMajor,
  MajorListQuery,
} from "@smart-sport/contracts";
import { and, asc, count, eq, inArray, type SQL, sql } from "drizzle-orm";
import { DataSourceRegistry } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import {
  type SchoolTransaction,
  SchoolWriteRepository,
} from "../../../infra/tenant/school-write.repository.js";
import {
  collegeScopeFilter,
  deletedCollegeScopeFilter,
  deletedMajorScopeFilter,
  majorScopeFilter,
  type SchoolStructureScope,
} from "../../../infra/tenant/scope-filter.js";
export type CollegeKind = "college" | "major";
@Injectable()
export class CollegesRepository extends SchoolWriteRepository {
  constructor(@Inject(DataSourceRegistry) sources: DataSourceRegistry) {
    super(sources);
  }
  private filter(
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    deletedAfter?: Date,
  ): SQL {
    if (deletedAfter)
      return kind === "college"
        ? deletedCollegeScopeFilter(school, scope, deletedAfter)
        : deletedMajorScopeFilter(school, scope, deletedAfter);
    return kind === "college"
      ? collegeScopeFilter(school, scope)
      : majorScopeFilter(school, scope);
  }
  async list(
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    query: MajorListQuery,
    id?: string,
    deletedAfter?: Date,
  ) {
    const table = kind === "college" ? school.t.colleges : school.t.majors;
    const keyword = query.keyword?.replace(/[\\%_]/g, "\\$&");
    const where = and(
      this.filter(school, scope, kind, deletedAfter),
      id ? eq(table.id, id) : undefined,
      kind === "major" && query.collegeId
        ? eq(school.t.majors.collegeId, query.collegeId)
        : undefined,
      keyword
        ? sql`${table.name} ILIKE ${`%${keyword}%`} ESCAPE '\\'`
        : undefined,
    );
    const total =
      (await school.db.select({ total: count() }).from(table).where(where))[0]
        ?.total ?? 0;
    if (kind === "college") {
      const items = await school.db
        .select({
          id: school.t.colleges.id,
          name: school.t.colleges.name,
          sort: school.t.colleges.sort,
          version: school.t.colleges.version,
          deletedAt: school.t.colleges.deletedAt,
        })
        .from(school.t.colleges)
        .where(where)
        .orderBy(
          asc(school.t.colleges.sort),
          asc(school.t.colleges.name),
          asc(school.t.colleges.id),
        )
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      return { items, total };
    }
    const m = school.t.majors,
      c = school.t.colleges;
    const items = await school.db
      .select({
        id: m.id,
        name: m.name,
        collegeId: m.collegeId,
        collegeName: c.name,
        version: m.version,
        deletedAt: m.deletedAt,
      })
      .from(m)
      .innerJoin(c, eq(c.id, m.collegeId))
      .where(where)
      .orderBy(asc(c.sort), asc(c.name), asc(m.name), asc(m.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    return { items, total };
  }
  async visible(
    tx: SchoolTransaction | SchoolDatabase["db"],
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    id: string,
    deletedAfter?: Date,
  ) {
    const table = kind === "college" ? school.t.colleges : school.t.majors;
    return (
      await tx
        .select()
        .from(table)
        .where(
          and(eq(table.id, id), this.filter(school, scope, kind, deletedAfter)),
        )
    )[0];
  }
  async allowed(
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    ids: string[],
    deletedAfter?: Date,
  ) {
    const table = kind === "college" ? school.t.colleges : school.t.majors;
    return new Set(
      (
        await school.db
          .select({ id: table.id })
          .from(table)
          .where(
            and(
              inArray(table.id, ids),
              this.filter(school, scope, kind, deletedAfter),
            ),
          )
      ).map((r) => r.id),
    );
  }
  async lockParents(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    ids: string[],
  ) {
    const c = school.t.colleges;
    return tx
      .select({ id: c.id })
      .from(c)
      .where(
        and(
          inArray(c.id, [...new Set(ids)]),
          collegeScopeFilter(school, scope),
        ),
      )
      .orderBy(asc(c.id))
      .for("share");
  }
  async target(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    id: string,
    deletedAfter?: Date,
  ) {
    const table = kind === "college" ? school.t.colleges : school.t.majors;
    return (
      await tx
        .select()
        .from(table)
        .where(
          and(eq(table.id, id), this.filter(school, scope, kind, deletedAfter)),
        )
        .for("update")
    )[0];
  }
  async hasChildren(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    kind: CollegeKind,
    id: string,
    includeDeleted = false,
  ) {
    const table = kind === "college" ? school.t.majors : school.t.classes;
    const parent =
      kind === "college" ? school.t.majors.collegeId : school.t.classes.majorId;
    return (
      (
        await tx
          .select({ id: table.id })
          .from(table)
          .where(
            and(
              eq(parent, id),
              includeDeleted ? undefined : sql`${table.deletedAt} IS NULL`,
            ),
          )
          .limit(1)
      ).length > 0
    );
  }
  async create(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    kind: CollegeKind,
    id: string,
    input: CreateCollege | CreateMajor,
    actorId: string,
  ) {
    const common = { id, createdBy: actorId, updatedBy: actorId };
    if (kind === "college")
      return (
        await tx
          .insert(school.t.colleges)
          .values({ ...(input as CreateCollege), ...common })
          .returning()
      )[0];
    return (
      await tx
        .insert(school.t.majors)
        .values({ ...(input as CreateMajor), ...common })
        .returning()
    )[0];
  }
  async update(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    scope: SchoolStructureScope,
    kind: CollegeKind,
    id: string,
    version: number,
    input: CreateCollege | CreateMajor | null,
    actorId: string,
    restore = false,
  ) {
    const condition = {
      id,
      version,
      actorId,
      scope: this.filter(
        school,
        scope,
        kind,
        restore ? new Date(0) : undefined,
      ),
    };
    if (kind === "college") {
      const repo = new Repository(tx, school.t.colleges);
      return restore
        ? repo.restoreWithVersion(condition)
        : input
          ? repo.updateWithVersion(condition, input as CreateCollege)
          : repo.softDeleteWithVersion(condition);
    }
    const repo = new Repository(tx, school.t.majors);
    return restore
      ? repo.restoreWithVersion(condition)
      : input
        ? repo.updateWithVersion(condition, input as CreateMajor)
        : repo.softDeleteWithVersion(condition);
  }
}
