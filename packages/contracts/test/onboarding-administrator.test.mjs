import assert from "node:assert/strict";
import test from "node:test";
import {
  onboardingAdministratorExample,
  onboardingAdministratorSchema,
} from "../dist/index.js";

test("首个管理员接受姓名与用户名或手机号，版本必填且不能注入角色和密码", () => {
  assert.deepEqual(
    onboardingAdministratorSchema.parse(onboardingAdministratorExample),
    onboardingAdministratorExample,
  );
  assert.equal(
    onboardingAdministratorSchema.safeParse({
      version: 6,
      data: {
        realName: "管理员",
        account: "13800005678",
        email: "admin@example.test",
      },
    }).success,
    true,
  );
  for (const data of [
    { realName: "", account: "a" },
    { realName: "管理员", account: "" },
    { ...onboardingAdministratorExample.data, roleIds: [] },
    { ...onboardingAdministratorExample.data, password: "invalid" },
    { ...onboardingAdministratorExample.data, email: "invalid" },
  ])
    assert.equal(
      onboardingAdministratorSchema.safeParse({ version: 6, data }).success,
      false,
    );
  assert.equal(
    onboardingAdministratorSchema.safeParse({
      data: onboardingAdministratorExample.data,
    }).success,
    false,
  );
});
