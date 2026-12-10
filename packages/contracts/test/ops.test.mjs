import assert from "node:assert/strict";
import { test } from "node:test";
import {
  opsFailedTasksSchema,
  opsOverviewSchema,
  opsQueueFailureParamsSchema,
  opsQueueFailuresSchema,
  opsRetryBodySchema,
  opsTenantMigrationsSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const ts = "2026-12-10T00:00:00.000Z";

test("队列失败列表拒绝无数据源与非法主题", () => {
  const body = opsQueueFailuresSchema.parse({
    items: [
      {
        id,
        datasource: "default",
        topic: "export.create.requested",
        schoolId: null,
        attempts: 11,
        updatedAt: ts,
        allowedActions: ["retry"],
      },
    ],
    sources: ["default"],
  });
  assert.equal(body.items[0].topic, "export.create.requested");
  assert.equal(
    opsQueueFailuresSchema.safeParse({
      items: [{ ...body.items[0], datasource: "Default" }],
      sources: ["default"],
    }).success,
    false,
  );
});

test("学校库迁移状态带重试资格且校验 schema 名", () => {
  const body = opsTenantMigrationsSchema.parse({
    items: [
      {
        schoolId: id,
        schoolName: "示例学校",
        schemaName: `school_${id.replaceAll("-", "")}`,
        datasource: "default",
        schemaVersion: 1,
        status: "failed",
        lastError: "学校迁移失败，请检查数据源、连接及登记权限",
        version: 2,
        canRetry: true,
        allowedActions: ["retry"],
      },
    ],
  });
  assert.equal(body.items[0].canRetry, true);
  assert.equal(
    opsTenantMigrationsSchema.safeParse({
      items: [{ ...body.items[0], schemaName: "school_x" }],
    }).success,
    false,
  );
});

test("失败任务与概览计数只接受非负整数", () => {
  assert.equal(
    opsFailedTasksSchema.parse({
      items: [
        {
          id,
          no: "TASK-1",
          type: "export",
          schoolId: null,
          status: "failed",
          error: "任务执行失败，请重试或联系管理员",
          createdAt: ts,
          updatedAt: ts,
          version: 1,
        },
      ],
    }).items[0].status,
    "failed",
  );
  assert.equal(
    opsOverviewSchema.parse({
      queueFailedCount: 1,
      tenantAttentionCount: 0,
      failedTaskCount: 2,
    }).failedTaskCount,
    2,
  );
  assert.equal(
    opsOverviewSchema.safeParse({
      queueFailedCount: -1,
      tenantAttentionCount: 0,
      failedTaskCount: 0,
    }).success,
    false,
  );
});

test("重试请求必须带版本，队列参数校验数据源", () => {
  assert.deepEqual(opsRetryBodySchema.parse({ version: 3 }), { version: 3 });
  assert.equal(opsRetryBodySchema.safeParse({}).success, false);
  assert.equal(
    opsQueueFailureParamsSchema.parse({ datasource: "remote", id }).datasource,
    "remote",
  );
  assert.equal(
    opsQueueFailureParamsSchema.safeParse({ datasource: "Remote!", id })
      .success,
    false,
  );
});
