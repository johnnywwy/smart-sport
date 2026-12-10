import assert from "node:assert/strict";
import { it } from "node:test";
import {
  featureToggleListSchema,
  featureToggleSchema,
  featureToggleSetSchema,
} from "../dist/index.js";

const toggle = {
  id: "01900000-0000-7000-8000-000000000001",
  scope: "global",
  targetId: null,
  appCode: "school",
  featureCode: "student",
  enabled: false,
  version: 2,
  updatedAt: "2026-12-11T00:00:00.000Z",
  allowedActions: ["update", "delete"],
};

it("功能开关行与列表契约可解析", () => {
  assert.deepEqual(featureToggleSchema.parse(toggle), toggle);
  assert.deepEqual(featureToggleListSchema.parse({ items: [toggle] }), {
    items: [toggle],
  });
});

it("设置开关契约校验作用域与功能码", () => {
  assert.equal(
    featureToggleSetSchema.parse({
      scope: "school",
      targetId: "01900000-0000-7000-8000-000000000002",
      appCode: "school",
      featureCode: "student",
      enabled: false,
    }).enabled,
    false,
  );
  assert.equal(
    featureToggleSetSchema.safeParse({
      scope: "global",
      appCode: "Bad App",
      featureCode: "student",
      enabled: true,
    }).success,
    false,
  );
});
