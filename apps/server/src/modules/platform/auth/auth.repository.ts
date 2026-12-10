import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, isNull, notInArray, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  identities,
  loginLogs,
  organizations,
  passwordHistory,
  refreshTokens,
  userSessions,
  users,
} from "../../../schema/public.js";

export type AuthTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type LoginMetadata = { ip: string; userAgent: string; traceId: string };

@Injectable()
export class AuthRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(callback: (tx: AuthTransaction) => Promise<T>) {
    return this.db.transaction(callback);
  }

  findAccount(tx: AuthTransaction, account: string, phoneHash: string) {
    // 多种标识匹配多个账号时拒绝登录，不猜测账号优先级。
    return tx
      .select()
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          or(
            eq(users.username, account),
            eq(users.email, account),
            eq(users.phoneHash, phoneHash),
          ),
        ),
      )
      .for("update");
  }

  requirePasswordChange(tx: AuthTransaction, userId: string) {
    return tx
      .update(users)
      .set({
        mustChangePassword: true,
        updatedAt: new Date(),
        version: sql`${users.version}+1`,
      })
      .where(eq(users.id, userId));
  }

  async identityCount(tx: AuthTransaction, userId: string) {
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(identities)
      .where(
        and(
          eq(identities.userId, userId),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
          notInArray(identities.type, ["student", "parent"]),
        ),
      );
    return row?.count ?? 0;
  }

  async resetFailures(tx: AuthTransaction, userId: string) {
    await tx
      .update(users)
      .set({
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date(),
        version: sql`${users.version} + 1`,
      })
      .where(eq(users.id, userId));
  }

  createSession(
    tx: AuthTransaction,
    session: typeof userSessions.$inferInsert,
  ) {
    return tx.insert(userSessions).values(session);
  }

  async recordLogin(
    tx: AuthTransaction,
    data: {
      userId: string | null;
      account: string;
      result: "success" | "bad_password" | "locked" | "disabled";
      metadata: LoginMetadata;
      date: Date;
    },
  ) {
    await tx.insert(loginLogs).values({
      userId: data.userId,
      usernameInput: data.account,
      result: data.result,
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      createdAt: data.date,
    });
    await auditWriter.write(tx, {
      userId: data.userId,
      action: "auth.login",
      targetType: "user",
      targetId: data.userId,
      changes: { result: data.result },
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      traceId: data.metadata.traceId,
      createdAt: data.date,
    });
  }
  async findRefresh(tx: AuthTransaction, tokenHash: string) {
    // 先只查历史定位账号，再按账号→会话→历史的固定顺序加锁，避免与登录互锁。
    const [token] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash));
    if (!token) return undefined;
    const [reference] = await tx
      .select({ userId: userSessions.userId })
      .from(userSessions)
      .where(eq(userSessions.id, token.sessionId));
    if (!reference) return undefined;
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, reference.userId))
      .for("update");
    const [session] = await tx
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, token.sessionId))
      .for("update");
    const [currentToken] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .for("update");
    return user && session && currentToken
      ? { user, session, token: currentToken }
      : undefined;
  }

  addRefresh(tx: AuthTransaction, value: typeof refreshTokens.$inferInsert) {
    return tx.insert(refreshTokens).values(value);
  }

  async rotateRefresh(
    tx: AuthTransaction,
    sessionId: string,
    oldHash: string,
    newHash: string,
    date: Date,
  ) {
    await tx
      .update(refreshTokens)
      .set({ consumedAt: date })
      .where(eq(refreshTokens.tokenHash, oldHash));
    await tx
      .update(userSessions)
      .set({
        refreshTokenHash: newHash,
        lastActiveAt: date,
        updatedAt: date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(eq(userSessions.id, sessionId));
  }

  /** 当前账号的在线会话；只返回未吊销、未过期且未删除的会话。 */
  activeSessions(tx: AuthTransaction, userId: string, now: Date) {
    return tx
      .select({
        session: userSessions,
        identity: identities,
        organization: organizations,
      })
      .from(userSessions)
      .leftJoin(
        identities,
        and(
          eq(identities.id, userSessions.identityId),
          eq(identities.userId, userId),
          isNull(identities.deletedAt),
        ),
      )
      .leftJoin(
        organizations,
        and(
          eq(organizations.id, identities.orgId),
          isNull(organizations.deletedAt),
        ),
      )
      .where(
        and(
          eq(userSessions.userId, userId),
          or(
            eq(userSessions.client, "admin"),
            eq(userSessions.client, "mobile"),
          ),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
          gt(userSessions.expiresAt, now),
        ),
      )
      .orderBy(desc(userSessions.lastActiveAt), desc(userSessions.createdAt));
  }

  async findOwnedSession(
    tx: AuthTransaction,
    sessionId: string,
    userId: string,
  ) {
    const [row] = await tx
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.deletedAt),
        ),
      )
      .for("update");
    return row;
  }

  /** 管理员强制下线前的组织归属核验：目标账号在操作人组织内有有效身份。 */
  async targetInOrganization(
    tx: AuthTransaction,
    orgId: string,
    userId: string,
  ) {
    const [row] = await tx
      .select({ id: identities.id })
      .from(identities)
      .where(
        and(
          eq(identities.orgId, orgId),
          eq(identities.userId, userId),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async revokeOwnedSession(
    tx: AuthTransaction,
    sessionId: string,
    userId: string,
    date: Date,
  ) {
    const [row] = await tx
      .update(userSessions)
      .set({
        revokedAt: date,
        updatedAt: date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
        ),
      )
      .returning({ id: userSessions.id });
    return row;
  }

  /** 强制下线时吊销目标用户全部未过期会话，返回被吊销的会话 ID。 */
  async revokeUserSessions(tx: AuthTransaction, userId: string, date: Date) {
    return tx
      .update(userSessions)
      .set({
        revokedAt: date,
        updatedAt: date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(
        and(
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
          gt(userSessions.expiresAt, date),
        ),
      )
      .returning({ id: userSessions.id });
  }

  async recordForceLogout(
    tx: AuthTransaction,
    data: {
      actorUserId: string;
      actorIdentityId: string;
      orgId: string;
      targetUserId: string;
      revokedCount: number;
      metadata: LoginMetadata;
      date: Date;
    },
  ) {
    await auditWriter.write(tx, {
      userId: data.actorUserId,
      identityId: data.actorIdentityId,
      orgId: data.orgId,
      action: "auth.force-logout",
      targetType: "user",
      targetId: data.targetUserId,
      changes: { revokedSessions: data.revokedCount },
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      traceId: data.metadata.traceId,
      createdAt: data.date,
    });
  }

  async recordRevokeOwnSession(
    tx: AuthTransaction,
    data: {
      userId: string;
      sessionId: string;
      targetSessionId: string;
      metadata: LoginMetadata;
      date: Date;
    },
  ) {
    const actor = await this.sessionActor(tx, data.userId, data.sessionId);
    await auditWriter.write(tx, {
      userId: data.userId,
      ...actor,
      action: "auth.session.revoke",
      targetType: "session",
      targetId: data.targetSessionId,
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      traceId: data.metadata.traceId,
      createdAt: data.date,
    });
  }

  async revokeSession(tx: AuthTransaction, sessionId: string, date: Date) {
    await tx
      .update(userSessions)
      .set({
        revokedAt: date,
        updatedAt: date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(
        and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)),
      );
  }

  async findIdentity(tx: AuthTransaction, identityId: string, userId: string) {
    const [identity] = await tx
      .select()
      .from(identities)
      .where(
        and(
          eq(identities.id, identityId),
          eq(identities.userId, userId),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
          notInArray(identities.type, ["student", "parent"]),
        ),
      );
    return identity;
  }

  async recordLogout(
    tx: AuthTransaction,
    userId: string,
    sessionId: string,
    metadata: LoginMetadata,
    date: Date,
  ) {
    return auditWriter.write(tx, {
      userId,
      ...(await this.sessionActor(tx, userId, sessionId)),
      action: "auth.logout",
      targetType: "session",
      targetId: sessionId,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      traceId: metadata.traceId,
      createdAt: date,
    });
  }

  async findSessionForPasswordChange(tx: AuthTransaction, sessionId: string) {
    const [session] = await tx
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, sessionId))
      .for("update");
    if (!session) return undefined;
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .for("update");
    return user ? { session, user } : undefined;
  }

  recentPasswordHashes(tx: AuthTransaction, userId: string, limit: number) {
    return tx
      .select({ passwordHash: passwordHistory.passwordHash })
      .from(passwordHistory)
      .where(eq(passwordHistory.userId, userId))
      .orderBy(sql`${passwordHistory.createdAt} DESC`)
      .limit(limit);
  }

  async changePassword(
    tx: AuthTransaction,
    data: {
      userId: string;
      sessionId: string;
      previousHash: string;
      passwordHash: string;
      tokenVersion: number;
      date: Date;
      metadata: LoginMetadata;
    },
  ) {
    await tx.insert(passwordHistory).values({
      userId: data.userId,
      passwordHash: data.previousHash,
      createdAt: data.date,
    });
    await tx
      .update(users)
      .set({
        passwordHash: data.passwordHash,
        mustChangePassword: false,
        passwordChangedAt: data.date,
        tokenVersion: data.tokenVersion,
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: data.date,
        version: sql`${users.version} + 1`,
      })
      .where(eq(users.id, data.userId));
    await tx
      .update(userSessions)
      .set({
        revokedAt: data.date,
        updatedAt: data.date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(
        and(
          eq(userSessions.userId, data.userId),
          sql`${userSessions.id} <> ${data.sessionId}`,
          isNull(userSessions.revokedAt),
        ),
      );
    await tx
      .update(userSessions)
      .set({ updatedAt: data.date, version: sql`${userSessions.version} + 1` })
      .where(eq(userSessions.id, data.sessionId));
    await tx
      .update(refreshTokens)
      .set({ tokenVersion: data.tokenVersion })
      .where(
        and(
          eq(refreshTokens.sessionId, data.sessionId),
          isNull(refreshTokens.consumedAt),
        ),
      );
    await auditWriter.write(tx, {
      userId: data.userId,
      ...(await this.sessionActor(tx, data.userId, data.sessionId)),
      action: "auth.password.change",
      targetType: "user",
      targetId: data.userId,
      changes: { password: "已修改" },
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      traceId: data.metadata.traceId,
      createdAt: data.date,
    });
  }
  /** 找回密码按已绑邮箱定位账号；邮箱唯一索引保证最多一行，停用账号不返回。 */
  async findByEmail(tx: AuthTransaction, email: string) {
    const [row] = await tx
      .select({
        id: users.id,
        username: users.username,
        passwordHash: users.passwordHash,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
      .for("update");
    return row ?? null;
  }

  /** 重置密码：与改密同口径，但吊销该账号全部会话（含所有端），审计只记“已通过邮箱重置”。 */
  async resetPassword(
    tx: AuthTransaction,
    data: {
      userId: string;
      previousHash: string;
      passwordHash: string;
      tokenVersion: number;
      date: Date;
      metadata: LoginMetadata;
    },
  ) {
    await tx.insert(passwordHistory).values({
      userId: data.userId,
      passwordHash: data.previousHash,
      createdAt: data.date,
    });
    await tx
      .update(users)
      .set({
        passwordHash: data.passwordHash,
        mustChangePassword: false,
        passwordChangedAt: data.date,
        tokenVersion: data.tokenVersion,
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: data.date,
        version: sql`${users.version} + 1`,
      })
      .where(eq(users.id, data.userId));
    const revoked = await tx
      .update(userSessions)
      .set({
        revokedAt: data.date,
        updatedAt: data.date,
        version: sql`${userSessions.version} + 1`,
      })
      .where(
        and(
          eq(userSessions.userId, data.userId),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
        ),
      )
      .returning({ id: userSessions.id });
    await auditWriter.write(tx, {
      userId: data.userId,
      action: "auth.password.reset",
      targetType: "user",
      targetId: data.userId,
      changes: { method: "email_code", revokedSessions: revoked.length },
      ip: data.metadata.ip,
      userAgent: data.metadata.userAgent,
      traceId: data.metadata.traceId,
      createdAt: data.date,
    });
    return revoked.length;
  }

  private async sessionActor(
    tx: AuthTransaction,
    userId: string,
    sessionId: string,
  ) {
    const [actor] = await tx
      .select({ identityId: identities.id, orgId: identities.orgId })
      .from(userSessions)
      .leftJoin(
        identities,
        and(
          eq(identities.id, userSessions.identityId),
          eq(identities.userId, userId),
        ),
      )
      .where(
        and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)),
      );
    // 退出/改密必须保留会话当时的身份，不因该身份被停用而抹去归属。
    return actor ?? { identityId: null, orgId: null };
  }
}
