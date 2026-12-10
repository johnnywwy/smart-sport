import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull } from "drizzle-orm";
import { DRIZZLE } from "../../../database/registry.js";
import { bindCodes } from "../../../schema/public.js";
import type { PlatformDb } from "./mobile-login.repository.js";

/** 绑定码仓储（T-204）：只存哈希，唯一索引保证每学生仅一条未撤销码。 */
@Injectable()
export class BindCodesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: PlatformDb) {}

  /** 当前未撤销且未删的码（可能已过期）。 */
  async findActive(studentIndexId: string) {
    const [row] = await this.db
      .select()
      .from(bindCodes)
      .where(
        and(
          eq(bindCodes.studentIndexId, studentIndexId),
          isNull(bindCodes.deletedAt),
          isNull(bindCodes.revokedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** 未过期且未撤销的码（绑定校验用）。 */
  async findValid(studentIndexId: string, now: Date) {
    const [row] = await this.db
      .select()
      .from(bindCodes)
      .where(
        and(
          eq(bindCodes.studentIndexId, studentIndexId),
          isNull(bindCodes.deletedAt),
          isNull(bindCodes.revokedAt),
          gt(bindCodes.expiresAt, now),
        ),
      )
      .limit(1);
    return row ?? null;
  }
}
