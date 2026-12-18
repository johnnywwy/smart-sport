import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import type { RopeStreamEvent } from "@smart-sport/contracts";
import { Redis } from "ioredis";
import { type Observable, Subject } from "rxjs";
import { SERVER_CONFIG } from "../../../server-config.js";

/**
 * 场次实时广播：进程内 Subject 负责本实例 SSE 订阅者，
 * Redis Pub/Sub 负责跨实例转发。发布失败只记日志，不回滚已提交的业务事务；
 * SSE 连接建立时会先发 snapshot，短暂漏消息可由快照与后续事件补齐。
 */
@Injectable()
export class RopeSessionBroadcastService implements OnModuleDestroy {
  private readonly logger = new Logger(RopeSessionBroadcastService.name);
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private readonly subjects = new Map<string, Subject<RopeStreamEvent>>();
  private readonly pattern = /^rope:session:[0-9a-f-]{36}:[0-9a-f-]{36}$/;

  constructor(@Inject(SERVER_CONFIG) config: ServerConfig) {
    this.publisher = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 0,
    });
    this.subscriber = this.publisher.duplicate();
    this.publisher.on("error", () => {});
    this.subscriber.on("error", () => {});
    this.subscriber.on("pmessage", (_pattern, channel, message) => {
      const screenPattern = /^rope:session:[0-9a-f-]{36}:[0-9a-f-]{36}:screen$/;
      const pairPattern = /^rope:screen-pair:[0-9a-f]{6}$/;
      const pkPattern =
        /^rope:pk:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      if (
        !this.pattern.test(channel) &&
        !screenPattern.test(channel) &&
        !pairPattern.test(channel) &&
        !pkPattern.test(channel)
      )
        return;
      try {
        const event = JSON.parse(message) as never;
        this.subjects.get(channel)?.next(event);
      } catch {
        this.logger.warn("跳绳场次广播消息解析失败");
      }
    });
    void this.subscriber.psubscribe("rope:session:*").catch(() => {
      this.logger.warn("跳绳场次广播订阅失败，本实例直连订阅仍可用");
    });
    void this.subscriber.psubscribe("rope:pk:*").catch(() => {
      this.logger.warn("跳绳 PK 广播订阅失败，本实例直连订阅仍可用");
    });
  }

  channel(schoolId: string, sessionId: string) {
    return `rope:session:${schoolId.toLowerCase()}:${sessionId.toLowerCase()}`;
  }

  stream(schoolId: string, sessionId: string): Observable<RopeStreamEvent> {
    const key = this.channel(schoolId, sessionId);
    let subject = this.subjects.get(key);
    if (!subject) {
      subject = new Subject<RopeStreamEvent>();
      this.subjects.set(key, subject);
    }
    return subject.asObservable();
  }

  async publish(event: RopeStreamEvent) {
    const key = this.channel(event.schoolId, event.sessionId);
    this.subjects.get(key)?.next(event);
    try {
      await this.publisher.publish(key, JSON.stringify(event));
    } catch {
      this.logger.warn("跳绳场次广播发布失败，本实例订阅者已收到");
    }
  }

  /** T-233 大屏专用通道：与场次流同键不同频段，避免大屏事件污染教师端契约。 */
  async publishScreen(schoolId: string, sessionId: string, payload: unknown) {
    const key = `${this.channel(schoolId, sessionId)}:screen`;
    this.subjects.get(key)?.next(payload as never);
    try {
      await this.publisher.publish(key, JSON.stringify(payload));
    } catch {
      this.logger.warn("跳绳大屏广播发布失败，本实例订阅者已收到");
    }
  }

  screenStream(schoolId: string, sessionId: string): Observable<unknown> {
    const key = `${this.channel(schoolId, sessionId)}:screen`;
    let subject = this.subjects.get(key) as unknown as
      | Subject<unknown>
      | undefined;
    if (!subject) {
      subject = new Subject<unknown>();
      this.subjects.set(key, subject as never);
    }
    return subject.asObservable();
  }

  /** T-237 配对桥接：按投屏码分频，授权成功时把令牌推回免登 waiting 流。 */
  pairChannel(pairCode: string) {
    return `rope:screen-pair:${pairCode}`;
  }

  async publishPairAuthorized(pairCode: string, payload: unknown) {
    const key = this.pairChannel(pairCode);
    this.subjects.get(key)?.next(payload as never);
    try {
      await this.publisher.publish(key, JSON.stringify(payload));
    } catch {
      this.logger.warn("跳绳投屏配对广播发布失败，本实例订阅者已收到");
    }
  }

  pairStream(pairCode: string): Observable<unknown> {
    const key = this.pairChannel(pairCode);
    let subject = this.subjects.get(key) as unknown as
      | Subject<unknown>
      | undefined;
    if (!subject) {
      subject = new Subject<unknown>();
      this.subjects.set(key, subject as never);
    }
    return subject.asObservable();
  }

  /** T-238 PK 房间通道：只广播聚合快照（room 事件），订阅者在建流时先取 snapshot。 */
  pkChannel(roomId: string) {
    return `rope:pk:${roomId.toLowerCase()}`;
  }

  async publishPk(roomId: string, payload: unknown) {
    const key = this.pkChannel(roomId);
    this.subjects.get(key)?.next(payload as never);
    try {
      await this.publisher.publish(key, JSON.stringify(payload));
    } catch {
      this.logger.warn("跳绳 PK 广播发布失败，本实例订阅者已收到");
    }
  }

  pkStream(roomId: string): Observable<unknown> {
    const key = this.pkChannel(roomId);
    let subject = this.subjects.get(key) as unknown as
      | Subject<unknown>
      | undefined;
    if (!subject) {
      subject = new Subject<unknown>();
      this.subjects.set(key, subject as never);
    }
    return subject.asObservable();
  }

  onModuleDestroy() {
    for (const subject of this.subjects.values()) subject.complete();
    this.subjects.clear();
    this.subscriber.disconnect();
    this.publisher.disconnect();
  }
}
