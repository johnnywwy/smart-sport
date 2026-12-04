import assert from "node:assert/strict";
import test from "node:test";
import {
  organizationCapabilitiesExample,
  organizationCapabilitiesSchema,
} from "../dist/index.js";

test("机构新增与修改能力单独下发，不接受未知动作或多余字段", () => {
  assert.ok(
    organizationCapabilitiesSchema.safeParse(organizationCapabilitiesExample)
      .success,
  );
  assert.ok(
    organizationCapabilitiesSchema.safeParse({ allowedActions: [] }).success,
  );
  assert.ok(
    organizationCapabilitiesSchema.safeParse({
      allowedActions: ["create"],
    }).success,
  );
  assert.equal(
    organizationCapabilitiesSchema.safeParse({
      allowedActions: ["delete"],
    }).success,
    false,
  );
  assert.equal(
    organizationCapabilitiesSchema.safeParse({
      allowedActions: ["create"],
      scope: "all",
    }).success,
    false,
  );
});
