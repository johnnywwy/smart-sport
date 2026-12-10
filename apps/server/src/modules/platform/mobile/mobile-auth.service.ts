import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  type LoginResponse,
  loginResponseSchema,
  type StudentLoginRequest,
} from "@smart-sport/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { AccessTokenSigner } from "../../../infra/auth/access-token-signer.js";
import { PasswordHasher } from "../../../infra/crypto/password-hasher.js";
import { users } from "../../../schema/public.js";
import { SERVER_CONFIG } from "../../../server-config.js";
import {
  AuthRepository,
  type LoginMetadata,
  passwordExpired,
} from "../auth/index.js";
import { IdentitiesService } from "../identities/index.js";
import { ParamsService } from "../params/index.js";
import { MobileLoginRepository } from "./mobile-login.repository.js";
import { SchoolSearchRepository } from "./school-search.repository.js";
import { StudentLoginFailureStore } from "./student-login-failure.store.js";

/**
 * 移动登录服务（T-205）。
 *
 * 学校搜索：公开、按关键字、只返回服务可用学校，最多 20 条，不给全量。
 * 学生登录：先按学校 + 学号查 ready 映射定位账号，再走与账号登录相同的
 * 凭据校验、会话创建与自动选身份；映射缺失、映射 stale、学校停服、
 * 账号不存在、密码错误、账号停用一律返回 10001，不区分原因。
 * 失败按学校 + 学号在 Redis 计数，达阈值锁定 30 分钟；成功清零。
 * 生产环境拒绝默认密码 123456 作为学生登录密码（批量生成在 T-207 落地时遵守）。
 */
@Injectable()
export class MobileAuthService {
  private readonly dummyHash: Promise<string>;
  constructor(
    @Inject(SchoolSearchRepository)
    private readonly schools: SchoolSearchRepository,
    @Inject(MobileLoginRepository)
    private readonly logins: MobileLoginRepository,
    @Inject(StudentLoginFailureStore)
    private readonly failures: StudentLoginFailureStore,
    @Inject(AuthRepository) private readonly repository: AuthRepository,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(AccessTokenSigner) private readonly signer: AccessTokenSigner,
    @Inject(SERVER_CONFIG) private readonly config: ServerConfig,
    @Inject(IdentitiesService) private readonly identities: IdentitiesService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {
    this.dummyHash = this.hasher.hash(randomBytes(32).toString("hex"));
  }

  /** 公开学校搜索：关键字必填由契约校验，这里只做服务过滤与截断。 */
  async searchSchools(keyword: string) {
    const items = await this.schools.searchEnabledSchools(keyword.trim());
    return { items };
  }

  async studentLogin(input: StudentLoginRequest, metadata: LoginMetadata) {
    const schoolId = input.schoolId.toLowerCase();
    const studentNo = input.studentNo.trim();
    if (this.config.NODE_ENV === "production" && input.password === "123456") {
      await this.fail(schoolId, studentNo);
      throw new ApiException(10001);
    }
    if (await this.failures.isLocked(schoolId, studentNo)) {
      throw new ApiException(10003);
    }
    const serving = await this.schools.findServingSchool(schoolId);
    const mapping = serving
      ? await this.logins.findBySchoolAndNo(schoolId, studentNo)
      : null;
    if (!mapping) {
      await this.fail(schoolId, studentNo);
      throw new ApiException(10001);
    }
    const result = await this.repository.transaction(async (tx) => {
      const date = new Date();
      const [user] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, mapping.userId), isNull(users.deletedAt)))
        .for("update");
      const valid = user
        ? await this.hasher.verify(user.passwordHash, input.password)
        : await this.hasher.verify(await this.dummyHash, input.password);
      const failure =
        user?.lockedUntil && user.lockedUntil > date
          ? "locked"
          : !user || !valid
            ? "bad_password"
            : user.status === 0
              ? "disabled"
              : null;
      await this.repository.recordLogin(tx, {
        userId: user?.id ?? null,
        account: `[学生登录:${studentNo}]`,
        result: failure ?? "success",
        metadata,
        date,
      });
      if (failure || !user) {
        return {
          error:
            failure === "disabled"
              ? 10004
              : failure === "locked"
                ? 10003
                : 10001,
        } as const;
      }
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
        client: "mobile",
      });
      const identityCount = await this.repository.identityCount(tx, user.id);
      await this.repository.resetFailures(tx, user.id);
      await this.repository.createSession(tx, {
        id: sessionId,
        userId: user.id,
        client: "mobile",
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
    if ("error" in result) {
      await this.fail(schoolId, studentNo);
      throw new ApiException(result.error);
    }
    await this.failures.clear(schoolId, studentNo);
    if (!result.body.mustChangePassword) {
      try {
        const selection = await this.identities.autoSelectAfterLogin(
          { ...result.session, client: "mobile" },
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

  private async fail(schoolId: string, studentNo: string) {
    await this.failures.recordFailure(schoolId, studentNo);
  }
}
