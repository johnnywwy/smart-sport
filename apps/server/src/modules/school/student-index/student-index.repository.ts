import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { dictItems, organizations } from "../../../schema/public.js";
import { studentIndex } from "../../../schema/student-index.js";

@Injectable()
export class StudentIndexRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async findIdType(value: string) {
    const [row] = await this.db
      .select({ enabled: dictItems.enabled })
      .from(dictItems)
      .where(
        and(
          eq(dictItems.typeCode, "document_type"),
          eq(dictItems.value, value),
          isNull(dictItems.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async findLatestByHash(idHash: string) {
    const [row] = await this.db
      .select({
        id: studentIndex.id,
        schoolId: studentIndex.schoolId,
        schoolName: organizations.name,
        status: studentIndex.status,
      })
      .from(studentIndex)
      .innerJoin(organizations, eq(organizations.id, studentIndex.schoolId))
      .where(
        and(
          eq(studentIndex.idHash, idHash),
          isNull(studentIndex.deletedAt),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(
        sql`CASE WHEN ${studentIndex.status} = 'studying' THEN 0 ELSE 1 END`,
        desc(studentIndex.updatedAt),
        desc(studentIndex.id),
      )
      .limit(1);
    return row ?? null;
  }
}
