import assert from "node:assert/strict";
import test from "node:test";
import {
  onboardingOptionsExample,
  onboardingOptionsSchema,
} from "../dist/index.js";

test("学校开通能力支持空库只读，不接受客户端注入额外系统能力", () => {
  assert.deepEqual(
    onboardingOptionsSchema.parse(onboardingOptionsExample),
    onboardingOptionsExample,
  );
  assert.equal(
    onboardingOptionsSchema.safeParse({
      allowedActions: ["create", "update"],
      sales: [{ id: "01940000-0000-7000-8000-000000000001", name: "负责销售" }],
    }).success,
    true,
  );
  assert.equal(
    onboardingOptionsSchema.safeParse({ allowedActions: ["delete"], sales: [] })
      .success,
    false,
  );
  assert.equal(
    onboardingOptionsSchema.safeParse({
      allowedActions: [],
      sales: [],
      password: "invalid",
    }).success,
    false,
  );
});
