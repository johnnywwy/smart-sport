import assert from "node:assert/strict";
import test from "node:test";
import {
  portalKpiQuerySchema,
  portalKpiSchema,
  portalKpisSchema,
} from "../dist/index.js";

const kpi = {
  key: "schools",
  label: "负责学校",
  value: 3,
  href: "/m/base/schools",
};

test("工作台指标查询只接受模块参数", () => {
  assert.ok(portalKpiQuerySchema.safeParse({ module: "base" }).success);
  assert.ok(
    portalKpiQuerySchema.safeParse({ module: "platform-admin" }).success,
  );
  assert.equal(portalKpiQuerySchema.safeParse({}).success, false);
  assert.equal(
    portalKpiQuerySchema.safeParse({ module: "base", schoolId: "x" }).success,
    false,
  );
});

test("工作台指标只返回当前值与可选跳转，无来源时不要求变化与趋势", () => {
  assert.ok(portalKpiSchema.safeParse(kpi).success);
  assert.ok(
    portalKpisSchema.safeParse({ module: "base", items: [kpi] }).success,
  );
  assert.equal(portalKpiSchema.safeParse({ ...kpi, value: -1 }).success, false);
  assert.equal(
    portalKpiSchema.safeParse({ ...kpi, href: "/login" }).success,
    false,
  );
});
