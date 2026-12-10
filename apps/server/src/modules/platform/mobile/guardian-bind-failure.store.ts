import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import { Redis } from "ioredis";
import { SERVER_CONFIG } from "../../../server-config.js";

/**
 * 家长绑定失败计数（T-206）：按学校 + 学号记，与学生登录失败分键，
 * 连续失败 5 次锁定该学号的绑定 30 分钟；绑定成功清零。
 * Redis 不可用时放行（计数缺失不拒绝正常请求），密码与绑定码校验仍是最终屏障。
 */
const MAX_FAILURES = 5;
const LOCK_SECONDS = 30 * 60;
const WINDOW_SECONDS = 30 * 60;

@Injectable()
export class GuardianBindFailureStore {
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

  private failKey(schoolId: string, studentNo: string) {
    return `smart-sport:bind:fail:${schoolId}:${studentNo.trim()}`;
  }
  private lockKey(schoolId: string, studentNo: string) {
    return `smart-sport:bind:fail-lock:${schoolId}:${studentNo.trim()}`;
  }

  async isLocked(schoolId: string, studentNo: string): Promise<boolean> {
    try {
      return Boolean(
        await this.redis.exists(this.lockKey(schoolId, studentNo)),
      );
    } catch {
      return false;
    }
  }

  async recordFailure(schoolId: string, studentNo: string): Promise<number> {
    try {
      const key = this.failKey(schoolId, studentNo);
      const count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, WINDOW_SECONDS);
      if (count >= MAX_FAILURES) {
        await this.redis.set(
          this.lockKey(schoolId, studentNo),
          "1",
          "EX",
          LOCK_SECONDS,
        );
        await this.redis.del(key);
      }
      return count;
    } catch {
      return 0;
    }
  }

  async clear(schoolId: string, studentNo: string): Promise<void> {
    try {
      await this.redis.del(
        this.failKey(schoolId, studentNo),
        this.lockKey(schoolId, studentNo),
      );
    } catch {
      // 清理失败不影响已成功的绑定结果。
    }
  }
}
