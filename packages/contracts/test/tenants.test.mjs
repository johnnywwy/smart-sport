import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tenantExportRequestSchema,
  tenantExportResultSchema,
  tenantListQuerySchema,
  tenantListSchema,
  tenantSchema,
  tenantVersionSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const tenant = {
  schoolId: id,
  schoolName: "示例学校",
  schemaName: `school_${id.replaceAll("-", "")}`,
  datasource: "default",
  schemaVersion: 3,
  status: "archived",
  version: 2,
  deliveryConfirmed: true,
  allowedActions: ["export", "destroy"],
};

test("学校库列表默认分页并按状态筛选，拒绝未知参数", () => {
  assert.deepEqual(tenantListQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
  });
  assert.equal(
    tenantListQuerySchema.parse({ status: "active", page: "2" }).page,
    2,
  );
  assert.equal(
    tenantListQuerySchema.safeParse({ status: "gone" }).success,
    false,
  );
  assert.equal(
    tenantListQuerySchema.safeParse({ schoolId: id }).success,
    false,
  );
});

test("学校库主体带交付确认与可执行动作", () => {
  assert.deepEqual(tenantSchema.parse(tenant), tenant);
  assert.equal(
    tenantSchema.safeParse({ ...tenant, deliveryConfirmed: "yes" }).success,
    false,
  );
  assert.equal(
    tenantSchema.safeParse({ ...tenant, schemaName: "school_x" }).success,
    false,
  );
  assert.equal(
    tenantListSchema.parse({
      items: [tenant],
      total: 1,
      page: 1,
      pageSize: 20,
    }).total,
    1,
  );
});

test("归档与销毁只接受乐观锁版本，导出无额外载荷", () => {
  assert.deepEqual(tenantVersionSchema.parse({ version: 0 }), { version: 0 });
  assert.equal(tenantVersionSchema.safeParse({}).success, false);
  assert.deepEqual(tenantExportRequestSchema.parse({}), {});
  assert.equal(
    tenantExportRequestSchema.safeParse({ fileId: id }).success,
    false,
  );
  assert.equal(tenantExportResultSchema.safeParse({ task: {} }).success, false);
});
