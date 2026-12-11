import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import { Redis } from "ioredis";
import { SERVER_CONFIG } from "../../../server-config.js";

/**
 * 学生登录失败计数（T-205）：按“学校 + 学号”记，与账号行无关，
 * 键名 login:fail:stu:{schoolId}:{studentNo}，与后台 login:fail:{username} 分开。
 * 连续失败达阈值后锁定一段时间；成功登录清零。Redis 不可用时放行计数缺失，
 * 不因缓存故障拒绝正常登录，数据库行锁仍是凭据校验的最终屏障。
 */
const MAX_FAILURES = 10;
const LOCK_SECONDS = 30 * 60;
const WINDOW_SECONDS = 30 * 60;

@Injectable()
export class StudentLoginFailureStore {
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
    return `smart-sport:login:fail:stu:${schoolId}:${studentNo.trim()}`;
  }
  private lockKey(schoolId: string, studentNo: string) {
    return `smart-sport:login:fail:stu-lock:${schoolId}:${studentNo.trim()}`;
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
      // 清理失败不影响已成功的登录结果。
    }
  }
}
