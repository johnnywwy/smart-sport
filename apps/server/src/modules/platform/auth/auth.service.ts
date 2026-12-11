import { createHash, createHmac, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  type AuthClient,
  type ChangePasswordRequest,
  type EmailCodeRequest,
  identitySummarySchema,
  identityTypeNames,
  type LoginRequest,
  type LoginResponse,
  loginResponseSchema,
  type ResetPasswordRequest,
  type UserSessionItem,
  userSessionsSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { AccessTokenSigner } from "../../../infra/auth/access-token-signer.js";
import { PasswordHasher } from "../../../infra/crypto/password-hasher.js";
import { SERVER_CONFIG } from "../../../server-config.js";
import { NotificationsService } from "../../foundation/notifications/index.js";
import { IdentitiesService } from "../identities/index.js";
import type { IdentityContext } from "../identity-context/index.js";
import { ParamsService } from "../params/index.js";
import { AuthRepository, type LoginMetadata } from "./auth.repository.js";
import { EmailCodeStore } from "./email-code.store.js";
import { passwordExpired } from "./password-expiry.js";
import { validateNewPassword } from "./password-policy.js";

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;
  constructor(
    @Inject(ParamsService) private readonly params: ParamsService,
    @Inject(AuthRepository) private readonly repository: AuthRepository,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(AccessTokenSigner) private readonly signer: AccessTokenSigner,
    @Inject(SERVER_CONFIG) private readonly config: ServerConfig,
    @Inject(IdentitiesService) private readonly identities: IdentitiesService,
    @Inject(EmailCodeStore) private readonly emailCodes: EmailCodeStore,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {
    this.dummyHash = this.hasher.hash(randomBytes(32).toString("hex"));
  }

  /** 校验凭据，在事务内记录登录并创建账号级会话。 */
  async login(input: LoginRequest, metadata: LoginMetadata) {
    const phoneHash = createHmac(
      "sha256",
      Buffer.from(this.config.STUDENT_HMAC_KEY, "base64"),
    )
      .update(`phone:${input.account}`)
      .digest("hex");
    const result = await this.repository.transaction(async (tx) => {
      const date = new Date();
      const matches = await this.repository.findAccount(
        tx,
        input.account,
        phoneHash,
      );
      const user = matches.length === 1 ? matches[0] : undefined;
      const valid = await this.hasher.verify(
        user?.passwordHash ?? (await this.dummyHash),
        input.password,
      );
      const failure =
        user?.lockedUntil && user.lockedUntil > date
          ? "locked"
          : !user || !valid
            ? "bad_password"
            : user.status === 0
              ? "disabled"
              : null;
      const safeAccount = /^\+?\d{7,15}$/.test(input.account)
        ? "[手机号已脱敏]"
        : input.account;
      await this.repository.recordLogin(tx, {
        userId: user?.id ?? null,
        account: safeAccount,
        result: failure ?? "success",
        metadata,
        date,
      });
      if (failure || !user)
        return {
          error:
            failure === "disabled"
              ? 10004
              : failure === "locked"
                ? 10003
                : 10001,
        } as const;
      const expireDays = await this.params.get("password.expire_days", tx);
      const mustChangePassword =
        user.mustChangePassword ||
        passwordExpired(user.passwordChangedAt, expireDays, date);
      if (mustChangePassword && !user.mustChangePassword)
        await this.repository.requirePasswordChange(tx, user.id);
      const sessionId = v7();
      const refreshToken = randomBytes(32).toString("base64url");
      const accessToken = await this.signer.signAccount({
        userId: user.id,
        sessionId,
        tokenVersion: user.tokenVersion,
      });
      const identityCount = await this.repository.identityCount(tx, user.id);
      await this.repository.resetFailures(tx, user.id);
      await this.repository.createSession(tx, {
        id: sessionId,
        userId: user.id,
        client: input.client,
        refreshTokenHash: createHash("sha256")
          .update(refreshToken)
          .digest("hex"),
        expiresAt: new Date(date.getTime() + 7 * 86400000),
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        lastActiveAt: date,
      });
      await this.repository.addRefresh(tx, {
        tokenHash: createHash("sha256").update(refreshToken).digest("hex"),
        sessionId,
        tokenVersion: user.tokenVersion,
      });
      return {
        body: {
          accessToken,
          mustChangePassword,
          identityCount,
          selectedIdentity: null,
        } as LoginResponse,
        refreshToken,
        session: {
          userId: user.id,
          sessionId,
          tokenVersion: user.tokenVersion,
        },
      };
    });
    // 失败记录先提交，再抛出 HTTP 错误，避免事务回滚丢失日志。
    if ("error" in result) throw new ApiException(result.error);
    if (!result.body.mustChangePassword) {
      try {
        const selection = await this.identities.autoSelectAfterLogin(
          { ...result.session, client: input.client },
          metadata,
        );
        result.body.identityCount = selection.identityCount;
        result.body.selectedIdentity = selection.selectedIdentity;
        if (selection.accessToken)
          result.body.accessToken = selection.accessToken;
      } catch (error) {
        await this.identities.revokeSession(result.session.sessionId);
        throw error;
      }
    }
    return {
      body: loginResponseSchema.parse(result.body),
      refreshToken: result.refreshToken,
    };
  }
  /** 原值消费后仍保留哈希；重放吊销结果必须提交后再返回 401。 */
  async refresh(
    refreshToken: string | undefined,
    client: AuthClient = "admin",
  ) {
    if (!refreshToken) throw new ApiException(10005);
    const oldHash = createHash("sha256").update(refreshToken).digest("hex");
    const result = await this.repository.transaction(async (tx) => {
      const found = await this.repository.findRefresh(tx, oldHash);
      if (!found) return null;
      const { user, session, token } = found;
      const date = new Date();
      if (session.revokedAt || session.deletedAt) return null;
      if (
        token.consumedAt ||
        session.refreshTokenHash !== oldHash ||
        session.expiresAt <= date ||
        user.deletedAt ||
        user.status !== 1 ||
        user.tokenVersion !== token.tokenVersion ||
        session.client !== client
      ) {
        await this.repository.revokeSession(tx, session.id, date);
        return null;
      }
      const input = {
        userId: user.id,
        sessionId: session.id,
        tokenVersion: user.tokenVersion,
        client:
          session.client === "mobile"
            ? ("mobile" as const)
            : ("admin" as const),
      };
      if (
        session.identityId &&
        !(await this.repository.findIdentity(tx, session.identityId, user.id))
      ) {
        await this.repository.revokeSession(tx, session.id, date);
        return null;
      }
      const accessToken = session.identityId
        ? await this.signer.signIdentity({
            ...input,
            identityId: session.identityId,
          })
        : await this.signer.signAccount(input);
      const nextToken = randomBytes(32).toString("base64url");
      const nextHash = createHash("sha256").update(nextToken).digest("hex");
      await this.repository.rotateRefresh(
        tx,
        session.id,
        oldHash,
        nextHash,
        date,
      );
      await this.repository.addRefresh(tx, {
        tokenHash: nextHash,
        sessionId: session.id,
        tokenVersion: user.tokenVersion,
      });
      return {
        body: { accessToken },
        client,
        refreshToken: nextToken,
        maxAge: Math.max(
          0,
          Math.floor((session.expiresAt.getTime() - date.getTime()) / 1000),
        ),
      };
    });
    if (!result) throw new ApiException(10005);
    return result;
  }

  /** 退出只依赖 HttpOnly Cookie，账号级或身份级 access 过期仍可退出。 */
  async logout(refreshToken: string | undefined, metadata: LoginMetadata) {
    if (!refreshToken) return;
    const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
    await this.repository.transaction(async (tx) => {
      const found = await this.repository.findRefresh(tx, tokenHash);
      if (!found || found.session.revokedAt || found.session.deletedAt) return;
      const date = new Date();
      await this.repository.revokeSession(tx, found.session.id, date);
      await this.repository.recordLogout(
        tx,
        found.user.id,
        found.session.id,
        metadata,
        date,
      );
    });
  }

  /** 本人在线会话列表；只返回自己的会话，当前会话置顶并标注，可下线其他会话。 */
  async listMySessions(claims: { userId: string; sessionId: string }) {
    const now = new Date();
    const rows = await this.repository.transaction((tx) =>
      this.repository.activeSessions(tx, claims.userId, now),
    );
    return userSessionsSchema.parse({
      items: rows.map((row): UserSessionItem => {
        const session = row.session;
        return {
          id: session.id,
          current: session.id === claims.sessionId,
          identity: row.identity
            ? identitySummarySchema.parse({
                id: row.identity.id,
                type: row.identity.type,
                typeName:
                  identityTypeNames[
                    row.identity.type as keyof typeof identityTypeNames
                  ],
                orgId: row.identity.orgId,
                orgName: row.organization?.name ?? "",
                departmentName: null,
                title: row.identity.title,
                roleIds: [],
                lastUsed: false,
                available: row.identity.status === 1,
                unavailableReason:
                  row.identity.status === 1 ? null : "身份已停用",
              })
            : null,
          client: session.client === "mobile" ? "mobile" : "admin",
          ip: session.ip,
          userAgent: session.userAgent,
          createdAt: session.createdAt.toISOString(),
          lastActiveAt: session.lastActiveAt.toISOString(),
          expiresAt: session.expiresAt.toISOString(),
          allowedActions: session.id === claims.sessionId ? [] : ["revoke"],
        };
      }),
    });
  }

  /** 下线本人某个会话；不能下线当前会话（当前会话用退出登录），越权会话返回 404。 */
  async revokeMySession(
    claims: { userId: string; sessionId: string },
    targetSessionId: string,
    metadata: LoginMetadata,
  ) {
    if (targetSessionId === claims.sessionId)
      throw new ApiException(90001, {
        fields: { session: ["当前会话请使用退出登录"] },
      });
    const date = new Date();
    const revoked = await this.repository.transaction(async (tx) => {
      const target = await this.repository.findOwnedSession(
        tx,
        targetSessionId.toLowerCase(),
        claims.userId,
      );
      if (!target || target.revokedAt || target.deletedAt)
        throw new ApiException(90004);
      const row = await this.repository.revokeOwnedSession(
        tx,
        targetSessionId.toLowerCase(),
        claims.userId,
        date,
      );
      if (!row) throw new ApiException(90004);
      await this.repository.recordRevokeOwnSession(tx, {
        userId: claims.userId,
        sessionId: claims.sessionId,
        targetSessionId: targetSessionId.toLowerCase(),
        metadata,
        date,
      });
      return row;
    });
    return revoked;
  }

  /** 管理员强制下线：目标用户在本组织有有效身份才可下线；该用户未过期会话全部吊销，跨组织返回 404。 */
  async forceLogout(
    actor: IdentityContext,
    targetUserId: string,
    orgId: string,
    metadata: LoginMetadata,
  ) {
    if (!actor.permissions.has("org:member:update"))
      throw new ApiException(11101);
    if (actor.orgId !== orgId) throw new ApiException(90004);
    const date = new Date();
    const targetUserIdValue = targetUserId.toLowerCase();
    await this.repository.transaction(async (tx) => {
      const inOrg = await this.repository.targetInOrganization(
        tx,
        orgId,
        targetUserIdValue,
      );
      if (!inOrg) throw new ApiException(90004);
      const revoked = await this.repository.revokeUserSessions(
        tx,
        targetUserIdValue,
        date,
      );
      // 审计只记录目标用户与已吊销会话数，不记录会话内容。
      await this.repository.recordForceLogout(tx, {
        actorUserId: actor.userId,
        actorIdentityId: actor.identityId,
        orgId,
        targetUserId: targetUserIdValue,
        revokedCount: revoked.length,
        metadata,
        date,
      });
      return revoked;
    });
  }

  /** 改密保留当前会话，但升级账号版本并吊销该账号的其他会话。 */
  async changePassword(
    refreshToken: string | undefined,
    accessToken: string | undefined,
    input: ChangePasswordRequest,
    metadata: LoginMetadata,
  ) {
    if (!refreshToken) throw new ApiException(10005);
    const claims = await this.signer.verify(accessToken);
    if (!claims) throw new ApiException(10005);
    const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
    const result = await this.repository.transaction(async (tx) => {
      const refresh = await this.repository.findRefresh(tx, tokenHash);
      if (
        !refresh ||
        refresh.session.revokedAt ||
        refresh.session.deletedAt ||
        refresh.session.expiresAt <= new Date() ||
        refresh.session.refreshTokenHash !== tokenHash ||
        refresh.token.consumedAt ||
        refresh.user.deletedAt ||
        refresh.user.status !== 1 ||
        refresh.user.tokenVersion !== refresh.token.tokenVersion ||
        claims.userId !== refresh.user.id ||
        claims.sessionId !== refresh.session.id ||
        claims.tokenVersion !== refresh.user.tokenVersion
      ) {
        return { error: 10005 } as const;
      }
      if (
        !(await this.hasher.verify(
          refresh.user.passwordHash,
          input.oldPassword,
        ))
      ) {
        return { error: 10001 } as const;
      }
      const fields = validateNewPassword(
        this.config,
        refresh.user.username,
        input.newPassword,
        await this.params.get("password.min_length", tx),
      );
      const previous = await this.repository.recentPasswordHashes(
        tx,
        refresh.user.id,
        2,
      );
      const reused = await Promise.all(
        [
          refresh.user.passwordHash,
          ...previous.map((row) => row.passwordHash),
        ].map((passwordHash) =>
          this.hasher.verify(passwordHash, input.newPassword),
        ),
      );
      if (reused.some(Boolean)) fields.push("不能与最近 3 次密码相同");
      if (fields.length) {
        return {
          error: 10006,
          data: { fields: { newPassword: fields } },
        } as const;
      }
      const tokenVersion = refresh.user.tokenVersion + 1;
      const passwordHash = await this.hasher.hash(input.newPassword);
      const date = new Date();
      await this.repository.changePassword(tx, {
        userId: refresh.user.id,
        sessionId: refresh.session.id,
        previousHash: refresh.user.passwordHash,
        passwordHash,
        tokenVersion,
        date,
        metadata,
      });
      return { tokenVersion, sessionId: refresh.session.id };
    });
    if ("error" in result) {
      throw new ApiException(
        result.error,
        "data" in result ? result.data : null,
      );
    }
    return result;
  }

  /** 发送邮箱验证码：账号不存在也按同样流程生成并登记待发件，不泄漏是否存在。 */
  async sendEmailCode(input: EmailCodeRequest) {
    if (input.purpose !== "reset_password") throw new ApiException(90001);
    const email = input.email.trim().toLowerCase();
    const issue = await this.emailCodes.prepare(email, input.purpose);
    if (issue.recent)
      throw new ApiException(10008, {
        fields: { email: ["验证码刚发送，请 60 秒后再试"] },
      });
    if (!issue.code) throw new ApiException(10008);
    const queued = await this.repository.transaction(async (tx) => {
      const found = await this.repository.findByEmail(tx, email);
      if (!found) return false;
      const row = await this.notifications.email(tx, {
        userId: found.id,
        identityId: null,
        schoolId: null,
        toEmail: email,
        subject: "智慧体育云找回密码验证码",
        body: `您的找回密码验证码为 ${issue.code}，5 分钟内有效，请勿转发给他人。`,
        dedupeKey: `email-code-reset:${found.id}:${Date.now()}`,
        actorId: found.id,
      });
      return Boolean(row);
    });
    // 事务提交成功后才让验证码在 Redis 生效，避免回滚留下可用的假验证码。
    if (queued) await this.emailCodes.commit(email, input.purpose, issue.code);
  }

  /** 邮箱验证码重置密码:验证码一次有效、五次失败作废;成功后全部会话失效。 */
  async resetPassword(input: ResetPasswordRequest, metadata: LoginMetadata) {
    const email = input.email.trim().toLowerCase();
    const ok = await this.emailCodes.verify(
      email,
      "reset_password",
      input.code,
    );
    if (!ok) throw new ApiException(10007);
    const result = await this.repository.transaction(async (tx) => {
      const user = await this.repository.findByEmail(tx, email);
      if (!user) return { error: 10007 } as const;
      const fields = validateNewPassword(
        this.config,
        user.username,
        input.newPassword,
        await this.params.get("password.min_length", tx),
      );
      const previous = await this.repository.recentPasswordHashes(
        tx,
        user.id,
        2,
      );
      const reused = await Promise.all(
        [user.passwordHash, ...previous.map((row) => row.passwordHash)].map(
          (passwordHash) => this.hasher.verify(passwordHash, input.newPassword),
        ),
      );
      if (reused.some(Boolean)) fields.push("不能与最近 3 次密码相同");
      if (fields.length)
        return {
          error: 10006,
          data: { fields: { newPassword: fields } },
        } as const;
      const passwordHash = await this.hasher.hash(input.newPassword);
      const date = new Date();
      await this.repository.resetPassword(tx, {
        userId: user.id,
        previousHash: user.passwordHash,
        passwordHash,
        tokenVersion: user.tokenVersion + 1,
        date,
        metadata,
      });
      return { ok: true as const };
    });
    if ("error" in result)
      throw new ApiException(
        result.error,
        "data" in result ? result.data : null,
      );
  }
}
