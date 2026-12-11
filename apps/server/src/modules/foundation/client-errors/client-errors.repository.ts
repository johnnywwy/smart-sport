import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { v7 } from "uuid";
import { DRIZZLE } from "../../../database/registry.js";
import { clientErrors } from "../../../schema/public.js";

export type ClientErrorInsert = {
  fingerprint: string;
  kind: "render" | "window" | "promise";
  message: string;
  stack: string | null;
  route: string | null;
  userAgent: string | null;
  identityId: string | null;
  orgId: string | null;
  schoolId: string | null;
  traceId: string | null;
};

/** 指纹只由已脱敏的稳定部分组成：类型、消息、栈首行与路由，时间与身份变化不拆分同一问题。 */
export function clientErrorFingerprint(input: {
  kind: string;
  message: string;
  stack: string | null;
  route: string | null;
}) {
  const firstStackLine = input.stack?.split("\n")[0]?.trim() ?? "";
  return createHash("sha256")
    .update(
      [input.kind, input.message, firstStackLine, input.route ?? ""].join("\n"),
    )
    .digest("hex");
}

@Injectable()
export class ClientErrorsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  /** 冲突时累加次数并更新最近出现时间；并发重复上报收敛到同一行。 */
  async record(input: ClientErrorInsert) {
    const id = v7();
    const rows = await this.db
      .insert(clientErrors)
      .values({
        id,
        fingerprint: input.fingerprint,
        kind: input.kind,
        message: input.message,
        stack: input.stack,
        route: input.route,
        userAgent: input.userAgent,
        identityId: input.identityId,
        orgId: input.orgId,
        schoolId: input.schoolId,
        traceId: input.traceId,
        occurrences: 1,
      })
      .onConflictDoUpdate({
        target: clientErrors.fingerprint,
        targetWhere: isNull(clientErrors.deletedAt),
        set: {
          occurrences: sql`${clientErrors.occurrences} + 1`,
          lastSeenAt: sql`now()`,
          updatedAt: sql`now()`,
          version: sql`${clientErrors.version} + 1`,
        },
      })
      .returning({
        id: clientErrors.id,
        occurrences: clientErrors.occurrences,
      });
    const row = rows[0];
    return {
      id: (row?.id ?? id).toLowerCase(),
      deduplicated: (row?.occurrences ?? 1) > 1,
    };
  }

  async count() {
    const [row] = await this.db
      .select({ value: sql<number>`count(*)::int` })
      .from(clientErrors)
      .where(isNull(clientErrors.deletedAt));
    return row?.value ?? 0;
  }
}
