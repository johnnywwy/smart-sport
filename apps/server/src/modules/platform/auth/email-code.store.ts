import { randomInt } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import { Redis } from "ioredis";
import { SERVER_CONFIG } from "../../../server-config.js";

const CODE_TTL_SECONDS = 5 * 60;
const RESEND_SECONDS = 60;
const DAILY_LIMIT = 10;
const MAX_ATTEMPTS = 5;

export type EmailCodeIssue = { code: string; recent: boolean };

/**
 * 邮箱验证码只存 Redis：验证码哈希、发送时间、每日次数与失败次数四键分离，
 * 不写数据库、不进日志。账号不存在时也走同一流程，避免探测账号存在。
 */
@Injectable()
export class EmailCodeStore {
  private readonly redis: Redis;
  constructor(@Inject(SERVER_CONFIG) private readonly config: ServerConfig) {
    this.redis = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 0,
    });
    this.redis.on("error", () => {});
  }

  private codeKey(email: string, purpose: string) {
    return `smart-sport:email-code:v1:${purpose}:${email.toLowerCase()}`;
  }
  private metaKey(email: string, purpose: string) {
    return `smart-sport:email-code-meta:v1:${purpose}:${email.toLowerCase()}`;
  }
  private limitKey(email: string) {
    const day = new Date().toISOString().slice(0, 10);
    return `smart-sport:email-code-limit:v1:${day}:${email.toLowerCase()}`;
  }

  /** 只检查发送资格并生成验证码，不写 Redis；写入在 commit 之后执行。 */
  async prepare(email: string, purpose: string): Promise<EmailCodeIssue> {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const now = Date.now();
    const meta = await this.redis.hgetall(this.metaKey(email, purpose));
    const lastSentAt = Number(meta?.sentAt ?? 0);
    if (lastSentAt && now - lastSentAt < RESEND_SECONDS * 1000) {
      return { code: "", recent: true };
    }
    const sentToday = Number((await this.redis.get(this.limitKey(email))) ?? 0);
    if (sentToday >= DAILY_LIMIT) return { code: "", recent: false };
    return { code, recent: false };
  }

  async commit(email: string, purpose: string, code: string) {
    const now = Date.now();
    await this.redis
      .multi()
      .set(this.codeKey(email, purpose), code, "EX", CODE_TTL_SECONDS)
      .hset(this.metaKey(email, purpose), {
        sentAt: String(now),
        attempts: "0",
      })
      .pexpire(this.metaKey(email, purpose), 24 * 60 * 60 * 1000)
      .incr(this.limitKey(email))
      .pexpire(this.limitKey(email), 24 * 60 * 60 * 1000)
      .exec();
    return { code, recent: false };
  }

  async sentToday(email: string) {
    return Number((await this.redis.get(this.limitKey(email))) ?? 0);
  }

  /** 返回 false 表示验证码错误或已过期；第五次失败即作废。 */
  async verify(email: string, purpose: string, input: string) {
    const expected = await this.redis.get(this.codeKey(email, purpose));
    if (!expected) return false;
    if (expected !== input) {
      const attempts = await this.redis.hincrby(
        this.metaKey(email, purpose),
        "attempts",
        1,
      );
      if (attempts >= MAX_ATTEMPTS)
        await this.redis.del(
          this.codeKey(email, purpose),
          this.metaKey(email, purpose),
        );
      return false;
    }
    await this.redis.del(
      this.codeKey(email, purpose),
      this.metaKey(email, purpose),
    );
    return true;
  }

  onApplicationShutdown() {
    this.redis.disconnect();
  }
}
