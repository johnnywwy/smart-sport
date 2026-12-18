import { randomBytes, randomInt } from "node:crypto";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import { Redis } from "ioredis";
import { SERVER_CONFIG } from "../../../server-config.js";

const PAIR_TTL_SECONDS = 5 * 60;
const TOKEN_TTL_SECONDS = 2 * 60 * 60;
const MAX_CONSECUTIVE_FAILURES = 5;
const FAILURE_WINDOW_SECONDS = 5 * 60;

export type RopeScreenPair = {
  pairCode: string;
  expiresAt: string;
};
export type RopeScreenTokenBinding = {
  schoolId: string;
  sessionId: string;
  authorizedByIdentityId: string;
  authorizedByUserId: string;
  expiresAt: string;
};

/**
 * 投屏码与 screen_token 只存 Redis：码 5 分钟、令牌 2 小时，
 * 令牌值不进日志、不进审计明细。下课/断开/删除令牌即吊销。
 */
@Injectable()
export class RopeScreenStore implements OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(@Inject(SERVER_CONFIG) config: ServerConfig) {
    this.redis = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 0,
    });
    this.redis.on("error", () => {});
  }

  private normalized(schoolId: string, sessionId: string, token: string) {
    return {
      schoolId: schoolId.toLowerCase(),
      sessionId: sessionId.toLowerCase(),
      token: token.trim(),
    };
  }

  private pairKey(pairCode: string) {
    return `smart-sport:rope-screen-pair:v1:${pairCode}`;
  }
  private pairFailureKey(pairCode: string) {
    return `smart-sport:rope-screen-pair-failure:v1:${pairCode}`;
  }
  private tokenKey(schoolId: string, sessionId: string) {
    return `smart-sport:rope-screen-token:v1:${schoolId}:${sessionId}`;
  }
  private tokenIndexKey(token: string) {
    return `smart-sport:rope-screen-token-index:v1:${token}`;
  }

  async issuePairCode(): Promise<RopeScreenPair> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const pairCode = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const claimed = await this.redis.set(
        this.pairKey(pairCode),
        "pending",
        "EX",
        PAIR_TTL_SECONDS,
        "NX",
      );
      if (claimed) {
        const expiresAt = new Date(
          Date.now() + PAIR_TTL_SECONDS * 1000,
        ).toISOString();
        return { pairCode, expiresAt };
      }
    }
    throw new Error("投屏码生成失败");
  }

  async recordPairFailure(pairCode: string) {
    const failures = await this.redis.incr(this.pairFailureKey(pairCode));
    if (failures === 1) {
      await this.redis.expire(
        this.pairFailureKey(pairCode),
        FAILURE_WINDOW_SECONDS,
      );
    }
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      await this.redis.del(
        this.pairKey(pairCode),
        this.pairFailureKey(pairCode),
      );
    }
    return failures;
  }

  async clearPairFailures(pairCode: string) {
    await this.redis.del(this.pairFailureKey(pairCode));
  }

  async consumePairCode(pairCode: string): Promise<boolean> {
    const deleted = await this.redis.del(this.pairKey(pairCode));
    await this.redis.del(this.pairFailureKey(pairCode));
    return deleted > 0;
  }

  async pairExists(pairCode: string): Promise<boolean> {
    return (await this.redis.get(this.pairKey(pairCode))) !== null;
  }

  async issueToken(
    binding: Omit<RopeScreenTokenBinding, "expiresAt">,
  ): Promise<{ token: string; expiresAt: string }> {
    const { schoolId, sessionId } = this.normalized(
      binding.schoolId,
      binding.sessionId,
      binding.authorizedByIdentityId,
    );
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.now() + TOKEN_TTL_SECONDS * 1000,
    ).toISOString();
    const stored: RopeScreenTokenBinding = {
      schoolId,
      sessionId,
      authorizedByIdentityId: binding.authorizedByIdentityId,
      authorizedByUserId: binding.authorizedByUserId,
      expiresAt,
    };
    const previous = await this.redis.get(this.tokenKey(schoolId, sessionId));
    await this.redis
      .multi()
      .set(
        this.tokenKey(schoolId, sessionId),
        JSON.stringify(stored),
        "EX",
        TOKEN_TTL_SECONDS,
      )
      .set(
        this.tokenIndexKey(token),
        JSON.stringify({ schoolId, sessionId }),
        "EX",
        TOKEN_TTL_SECONDS,
      )
      .exec();
    if (previous) {
      try {
        const previousBinding = JSON.parse(previous) as RopeScreenTokenBinding;
        void previousBinding;
      } catch {
        // 旧值不可解析时不影响新令牌生效。
      }
    }
    return { token, expiresAt };
  }

  async resolveToken(token: string): Promise<RopeScreenTokenBinding | null> {
    const trimmed = token.trim();
    if (!trimmed) return null;
    const binding = await this.redis.get(this.tokenIndexKey(trimmed));
    if (!binding) return null;
    let schoolId = "";
    let sessionId = "";
    try {
      const parsedIndex = JSON.parse(binding) as {
        schoolId?: string;
        sessionId?: string;
      };
      schoolId = parsedIndex.schoolId ?? "";
      sessionId = parsedIndex.sessionId ?? "";
    } catch {
      const parts = binding.split(":");
      schoolId = parts[0] ?? "";
      sessionId = parts.slice(1).join(":") ?? "";
    }
    if (!schoolId || !sessionId) return null;
    const raw = await this.redis.get(this.tokenKey(schoolId, sessionId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as RopeScreenTokenBinding;
      if (
        parsed.schoolId !== schoolId ||
        parsed.sessionId !== sessionId ||
        Date.parse(parsed.expiresAt) <= Date.now()
      )
        return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async revokeToken(schoolId: string, sessionId: string): Promise<boolean> {
    const normalized = this.normalized(schoolId, sessionId, "");
    const raw = await this.redis.get(
      this.tokenKey(normalized.schoolId, normalized.sessionId),
    );
    if (!raw) return false;
    await this.redis.del(
      this.tokenKey(normalized.schoolId, normalized.sessionId),
    );
    // token-index 随 TTL 自然过期；旧令牌在 revocation 后 resolve 时因主记录缺失返回 null。
    return true;
  }

  onApplicationShutdown() {
    this.redis.disconnect();
  }
}
