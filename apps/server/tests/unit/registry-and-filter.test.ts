import type { ArgumentsHost } from "@nestjs/common";
import type { HttpAdapterHost } from "@nestjs/core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ClsService } from "nestjs-cls";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiExceptionFilter } from "../../src/api-response.js";
import { DataSourceRegistry } from "../../src/database/registry.js";

describe("DataSourceRegistry.keyOfDb", () => {
  it("区分不同主机并兼容省略默认端口 5432 的连接串", () => {
    const registry = new DataSourceRegistry({
      DATABASE_URL: "postgres://user:pass@db-primary.internal/smart_sport",
      EXTRA_DATASOURCES: {
        secondary:
          "postgres://user:pass@db-secondary.internal:5432/smart_sport",
      },
    });
    const fakeTx = (host: string, port: number, database: string) =>
      ({
        session: {
          client: { connectionParameters: { host, port, database } },
        },
      }) as unknown as NodePgDatabase;

    expect(
      registry.keyOfDb(fakeTx("db-primary.internal", 5432, "smart_sport")),
    ).toBe("default");
    expect(
      registry.keyOfDb(fakeTx("db-secondary.internal", 5432, "smart_sport")),
    ).toBe("secondary");
    expect(
      registry.keyOfDb(fakeTx("db-unknown.internal", 5432, "smart_sport")),
    ).toBeUndefined();
  });
});

describe("ApiExceptionFilter ZodError 处理", () => {
  it("未包裹的 ZodError 统一映射为 400 与错误码 90001", () => {
    const reply = vi.fn();
    const filter = new ApiExceptionFilter(
      {
        httpAdapter: {
          isHeadersSent: () => false,
          reply,
          end: vi.fn(),
        },
      } as unknown as HttpAdapterHost,
      { getId: () => "trace-test" } as unknown as ClsService,
    );
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({}),
        getRequest: () => ({ id: "req-1" }),
      }),
    } as unknown as ArgumentsHost;

    let thrown: unknown;
    try {
      z.object({ id: z.uuidv7() }).parse({ id: "not-a-uuid" });
    } catch (error) {
      thrown = error;
    }

    filter.catch(thrown, host);
    expect(reply).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        code: 90001,
        data: { fields: { id: ["格式或取值不符合要求"] } },
        traceId: "trace-test",
      }),
      400,
    );
  });
});
