import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { DRIZZLE } from "../../../database/registry.js";
import { guardianLinks } from "../../../schema/public.js";
import type { PlatformDb } from "./mobile-login.repository.js";

/** 监护关系仓储（T-204）：每孩未解除上限 4 条由绑定入口校验，这里只做计数与查询。 */
@Injectable()
export class GuardianLinksRepository {
  constructor(@Inject(DRIZZLE) private readonly db: PlatformDb) {}

  /** 某学生当前有效的家长数（未软删且未解绑）。 */
  async countActiveForStudent(studentIndexId: string): Promise<number> {
    const rows = await this.db
      .select({ id: guardianLinks.id })
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
    return rows.length;
  }

  /** 家长账号与某学生之间未删除的关系（已解绑的也返回，供重复绑定判断）。 */
  async findByUserAndStudent(userId: string, studentIndexId: string) {
    const [row] = await this.db
      .select()
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          eq(guardianLinks.studentIndexId, studentIndexId),
          isNull(guardianLinks.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 某家长绑定的全部未解绑孩子（按学生索引返回，学校归属由调用方现算）。 */
  async listActiveForUser(userId: string) {
    return this.db
      .select()
      .from(guardianLinks)
      .where(
        and(
          eq(guardianLinks.userId, userId),
          isNull(guardianLinks.deletedAt),
          isNull(guardianLinks.revokedAt),
        ),
      );
  }
}
