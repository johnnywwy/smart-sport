import type { DatabaseConfig } from "@smart-sport/config/env";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";

export const DRIZZLE = Symbol("DRIZZLE");

export class DataSourceRegistry {
  private readonly sources = new Map<string, string>();
  private readonly connections = new Map<
    string,
    { pool: pg.Pool; db: NodePgDatabase }
  >();
  private closing: Promise<void> | undefined;

  constructor(config: DatabaseConfig) {
    this.sources.set("default", config.DATABASE_URL);
    for (const [key, url] of Object.entries(config.EXTRA_DATASOURCES)) {
      this.sources.set(key, url);
    }
  }

  /** 配置键不含连接串，供逐数据源迁移和投递。 */
  keys() {
    return [...this.sources.keys()];
  }

  get(key = "default") {
    if (this.closing) throw new Error("数据源已关闭");
    const existing = this.connections.get(key);
    if (existing) return existing;
    const connectionString = this.sources.get(key);
    if (!connectionString) throw new Error("未配置的数据源");
    const pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 2000,
    });
    pool.on("error", () =>
      console.error("PostgreSQL 空闲连接异常，连接池已移除该连接"),
    );
    const source = { pool, db: drizzle(pool) };
    this.connections.set(key, source);
    return source;
  }

  /** 事务对象 -> 数据源 key：session.client 是单连接客户端，其 pool 指向所属连接池。 */
  keyOfDb(db: NodePgDatabase): string | undefined {
    const anyDb = db as unknown as {
      $client?: { options?: unknown };
      session?: { client?: { pool?: unknown; connectionParameters?: unknown } };
    };
    const client = anyDb.session?.client;
    const poolFromTx = client?.pool;
    if (poolFromTx) {
      for (const [key, conn] of this.connections) {
        if ((conn.pool as unknown) === poolFromTx) return key;
      }
    }
    // 事务客户端没有 pool 引用时（经其他 Drizzle 包装开启的事务），
    // 按连接参数（host/port/database）与各数据源配置比对。
    {
      const params = client?.connectionParameters as
        | { host?: string; port?: number; database?: string }
        | undefined;
      if (params)
        for (const key of this.keys()) {
          const url = this.sources.get(key);
          if (!url) continue;
          try {
            const parsed = new URL(url);
            const dbName = decodeURIComponent(
              parsed.pathname.replace(/^\//, ""),
            );
            const urlPort = parsed.port || "5432";
            const paramPort = String(params.port ?? 5432);
            const hostMatches = !params.host || parsed.hostname === params.host;
            if (
              hostMatches &&
              dbName === params.database &&
              urlPort === paramPort
            )
              return key;
          } catch {
            // 连接串格式异常时不猜测，继续走后面的未命中路径。
          }
        }
    }
    // 非事务 db：$client 即连接池本体（drizzle(pool) 的 $client 是 BoundPool 包装，options 里有连接串配置）
    for (const [key, conn] of this.connections) {
      if ((db as unknown) === (conn.db as unknown)) return key;
      const poolOfDb = (db as unknown as { $client?: unknown }).$client;
      if (poolOfDb && (poolOfDb as unknown) === (conn.pool as unknown))
        return key;
    }
    return undefined;
  }

  onApplicationShutdown() {
    this.closing ??= Promise.all(
      [...this.connections.values()].map(({ pool }) => pool.end()),
    ).then(() => undefined);
    return this.closing;
  }
}
