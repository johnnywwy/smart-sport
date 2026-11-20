import assert from "node:assert/strict";
import test from "node:test";
import {
  collegeCapabilitiesExample,
  collegeCapabilitiesQuerySchema,
  collegeCapabilitiesSchema,
  collegeExample,
} from "../dist/index.js";

test("院系新增能力按选中学院单独查询，不允许客户端宣称权限范围", () => {
  assert.ok(collegeCapabilitiesQuerySchema.safeParse({}).success);
  assert.ok(
    collegeCapabilitiesQuerySchema.safeParse({ collegeId: collegeExample.id })
      .success,
  );
  for (const q of [{ collegeId: "全部" }, { all: true }, { scope: "all" }])
    assert.equal(collegeCapabilitiesQuerySchema.safeParse(q).success, false);
  assert.ok(
    collegeCapabilitiesSchema.safeParse(collegeCapabilitiesExample).success,
  );
  assert.equal(
    collegeCapabilitiesSchema.safeParse({ canCreateCollege: true }).success,
    false,
  );
});
