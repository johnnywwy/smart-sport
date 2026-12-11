import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  type auditLogs,
  departments,
  identities,
  identityRoles,
  organizations,
  regions,
  roles,
  userSessions,
  users,
} from "../../../schema/public.js";

export type MemberTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type MemberIdentityRow = typeof identities.$inferSelect;

@Injectable()
export class MembersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}
  transaction<T>(fn: (tx: MemberTransaction) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(1936749167, 41)`);
      return fn(tx);
    });
  }
  /** 跨模块事务也须在权限修订屏障和任何业务行锁之前获取成员锁。 */
  lock(tx: MemberTransaction) {
    return tx.execute(sql`SELECT pg_advisory_xact_lock(1936749167, 41)`);
  }
  async organization(tx: MemberTransaction, id: string, lock = false) {
    const query = tx
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)));
    return (lock ? await query.for("update") : await query)[0];
  }
  async regionPath(tx: MemberTransaction, code: string | null) {
    if (!code) return undefined;
    return (
      await tx
        .select({ path: regions.path })
        .from(regions)
        .where(eq(regions.code, code))
    )[0]?.path;
  }
  async find(
    tx: MemberTransaction,
    orgId: string,
    id: string,
    lock = false,
    deleted = false,
  ) {
    const query = tx
      .select({
        identity: identities,
        user: users,
        departmentName: departments.name,
      })
      .from(identities)
      .innerJoin(users, eq(users.id, identities.userId))
      .leftJoin(
        departments,
        and(
          eq(departments.id, identities.departmentId),
          isNull(departments.deletedAt),
        ),
      )
      .where(
        and(
          eq(identities.orgId, orgId),
          eq(identities.id, id),
          inArray(identities.type, [
            "company",
            "bureau",
            "agent",
            "school",
            "teacher",
          ]),
          deleted
            ? isNotNull(identities.deletedAt)
            : isNull(identities.deletedAt),
          isNull(users.deletedAt),
        ),
      );
    return (
      lock ? await query.for("update", { of: identities }) : await query
    )[0];
  }
  async identityByUser(
    tx: MemberTransaction,
    orgId: string,
    userId: string,
    type: "teacher" | "school",
  ) {
    return (
      await tx
        .select({ identity: identities })
        .from(identities)
        .where(
          and(
            eq(identities.orgId, orgId),
            eq(identities.userId, userId),
            eq(identities.type, type),
            isNull(identities.deletedAt),
          ),
        )
        .for("update", { of: identities })
    )[0]?.identity;
  }
  async department(tx: MemberTransaction, orgId: string, id: string) {
    return (
      await tx
        .select()
        .from(departments)
        .where(
          and(
            eq(departments.orgId, orgId),
            eq(departments.id, id),
            isNull(departments.deletedAt),
          ),
        )
    )[0];
  }
  departmentOptions(tx: MemberTransaction, orgId: string) {
    return tx
      .select({
        id: departments.id,
        name: departments.name,
        parentId: departments.parentId,
      })
      .from(departments)
      .where(and(eq(departments.orgId, orgId), isNull(departments.deletedAt)))
      .orderBy(departments.sort, departments.name, departments.id);
  }
  organizationRoles(tx: MemberTransaction, orgId: string, types: string[]) {
    return tx
      .select()
      .from(roles)
      .where(
        and(
          eq(roles.status, 1),
          isNull(roles.deletedAt),
          inArray(roles.identityType, types),
          or(
            and(eq(roles.kind, "preset"), isNull(roles.orgId)),
            and(eq(roles.kind, "custom"), eq(roles.orgId, orgId)),
          ),
        ),
      )
      .orderBy(roles.name, roles.id);
  }
  bindings(tx: MemberTransaction, identityId: string) {
    return tx
      .select({ id: identityRoles.roleId })
      .from(identityRoles)
      .where(eq(identityRoles.identityId, identityId));
  }
  roleRows(tx: MemberTransaction, ids: string[]) {
    if (!ids.length) return [];
    return tx
      .select()
      .from(roles)
      .where(
        and(
          inArray(roles.id, ids),
          eq(roles.status, 1),
          isNull(roles.deletedAt),
        ),
      );
  }
  accountMatches(tx: MemberTransaction, value: string, phoneHash: string) {
    return tx
      .select()
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          or(
            eq(users.username, value),
            eq(users.email, value),
            eq(users.phoneHash, phoneHash),
          ),
        ),
      )
      .for("update");
  }
  async lockAccount(tx: MemberTransaction, id: string) {
    return (
      await tx.select().from(users).where(eq(users.id, id)).for("update")
    )[0];
  }
  async insertAccount(tx: MemberTransaction, input: typeof users.$inferInsert) {
    return (
      await tx.insert(users).values(input).onConflictDoNothing().returning()
    )[0];
  }
  async insertIdentity(
    tx: MemberTransaction,
    input: typeof identities.$inferInsert,
  ) {
    return (
      await tx
        .insert(identities)
        .values(input)
        .onConflictDoNothing()
        .returning()
    )[0];
  }
  async replaceRoles(tx: MemberTransaction, id: string, roleIds: string[]) {
    await tx.delete(identityRoles).where(eq(identityRoles.identityId, id));
    if (roleIds.length)
      await tx
        .insert(identityRoles)
        .values(roleIds.map((roleId) => ({ identityId: id, roleId })));
  }
  async update(
    tx: MemberTransaction,
    row: MemberIdentityRow,
    version: number,
    actorId: string,
    changes: Partial<
      Pick<MemberIdentityRow, "departmentId" | "title" | "status">
    >,
  ) {
    return (
      await tx
        .update(identities)
        .set({
          ...changes,
          version: sql`${identities.version}+1`,
          updatedAt: new Date(),
          updatedBy: actorId,
        })
        .where(
          and(
            eq(identities.id, row.id),
            eq(identities.orgId, row.orgId),
            eq(identities.version, version),
            isNull(identities.deletedAt),
          ),
        )
        .returning()
    )[0];
  }
  audit(tx: MemberTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
  async softDelete(
    tx: MemberTransaction,
    id: string,
    orgId: string,
    actorId: string,
  ) {
    const now = new Date();
    return (
      await tx
        .update(identities)
        .set({
          status: 0,
          deletedAt: now,
          updatedAt: now,
          updatedBy: actorId,
          version: sql`${identities.version}+1`,
        })
        .where(
          and(
            eq(identities.id, id),
            eq(identities.orgId, orgId),
            isNull(identities.deletedAt),
          ),
        )
        .returning()
    )[0];
  }
  /** 教师回收站恢复：身份回到启用且未删除；原会话不恢复，须重新登录。 */
  async restoreIdentity(
    tx: MemberTransaction,
    id: string,
    orgId: string,
    actorId: string,
  ) {
    const now = new Date();
    return (
      await tx
        .update(identities)
        .set({
          status: 1,
          deletedAt: null,
          updatedAt: now,
          updatedBy: actorId,
          version: sql`${identities.version}+1`,
        })
        .where(
          and(
            eq(identities.id, id),
            eq(identities.orgId, orgId),
            sql`${identities.deletedAt} IS NOT NULL`,
          ),
        )
        .returning()
    )[0];
  }
  revokeSessions(tx: MemberTransaction, identityId: string) {
    return tx
      .update(userSessions)
      .set({
        revokedAt: new Date(),
        updatedAt: new Date(),
        version: sql`${userSessions.version}+1`,
      })
      .where(
        and(
          eq(userSessions.identityId, identityId),
          isNull(userSessions.revokedAt),
        ),
      );
  }
}
