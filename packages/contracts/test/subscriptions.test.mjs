import assert from "node:assert/strict";
import test from "node:test";
import {
  apiErrors,
  schoolAppsSchema,
  subscriptionExamples,
  subscriptionParamsSchema,
  subscriptionQuerySchema,
  subscriptionRequestCreateSchema,
  subscriptionRequestOptionsSchema,
  subscriptionRequestQuerySchema,
} from "../dist/index.js";

test("服务查询严格校验分页、状态与到期天数", () => {
  assert.deepEqual(subscriptionQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
  });
  assert.equal(
    subscriptionQuerySchema.parse({ expiringInDays: "0" }).expiringInDays,
    0,
  );
  for (const input of [
    { page: "0" },
    { status: "pending" },
    { expiringInDays: "-1" },
    { expiringInDays: "3651" },
    { sort: "secret" },
  ])
    assert.equal(subscriptionQuerySchema.safeParse(input).success, false);
});
test("学校应用示例与参数符合共享契约", () => {
  assert.equal(
    schoolAppsSchema.parse(subscriptionExamples.apps).accessMode,
    "readonly",
  );
  assert.equal(
    subscriptionParamsSchema.safeParse({ schoolId: "bad" }).success,
    false,
  );
  for (const code of [13001, 13002, 13003, 13004])
    assert.equal(apiErrors[code].status, 403);
});

test("开通申请契约带默认值并拒绝错误日期、重复应用与无合同续约", () => {
  const base = {
    type: "open",
    serviceStart: "2026-12-01",
    serviceEnd: "2027-11-30",
  };
  assert.deepEqual(subscriptionRequestCreateSchema.parse(base), {
    ...base,
    contractNo: null,
    salesIdentityId: null,
    apps: [],
  });
  const app = {
    code: "school",
    startDate: "2026-12-01",
    endDate: "2027-11-30",
    source: "contract",
  };
  assert.equal(
    subscriptionRequestCreateSchema.safeParse({
      ...base,
      contractNo: "HT-1",
      apps: [app],
    }).success,
    true,
  );
  for (const input of [
    { ...base, serviceEnd: "2026-11-30" },
    {
      ...base,
      contractNo: "HT-1",
      apps: [app, app],
    },
    {
      ...base,
      contractNo: "HT-1",
      apps: [{ ...app, endDate: "2026-11-01" }],
    },
    {
      type: "renew",
      serviceStart: "2026-12-01",
      serviceEnd: "2027-11-30",
    },
  ])
    assert.equal(
      subscriptionRequestCreateSchema.safeParse(input).success,
      false,
    );
});

test("申请查询与能力契约严格校验", () => {
  assert.deepEqual(subscriptionRequestQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
  });
  assert.equal(
    subscriptionRequestQuerySchema.parse({ type: "change", status: "pending" })
      .type,
    "change",
  );
  assert.equal(
    subscriptionRequestQuerySchema.safeParse({ type: "delete" }).success,
    false,
  );
  assert.deepEqual(
    subscriptionRequestOptionsSchema.parse({
      canCreate: true,
      canApprove: false,
    }),
    { canCreate: true, canApprove: false },
  );
});
