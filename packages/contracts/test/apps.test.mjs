import assert from "node:assert/strict";
import test from "node:test";
import {
  agentDelegablePermissions,
  appDefinitions,
  appRegistry,
  permissionErrors,
  presetRoles,
} from "../dist/index.js";

test("声明全部应用与功能模块（含 M4 跳绳）", () => {
  assert.deepEqual(Object.keys(appRegistry), [
    "system",
    "platform",
    "org",
    "ops",
    "school",
    "rope",
  ]);
  assert.equal(appDefinitions.length, 6);
  assert.equal(
    appDefinitions.reduce(
      (count, app) => count + Object.keys(app.features).length,
      0,
    ),
    34,
  );
});

test("每个菜单引用本应用功能模块且 key 与路径唯一", () => {
  for (const app of appDefinitions) {
    const featureCodes = new Set(Object.keys(app.features));
    assert.equal(
      new Set(app.menus.map(({ key }) => key)).size,
      app.menus.length,
    );
    assert.equal(
      new Set(app.menus.map(({ path }) => path)).size,
      app.menus.length,
    );
    for (const menu of app.menus) assert(featureCodes.has(menu.feature));
  }
});

test("敏感与审核动作只出现在规格指定模块", () => {
  const specialActions = appDefinitions.flatMap((app) =>
    Object.entries(app.features).flatMap(([feature, definition]) =>
      definition.actions
        .filter((action) => action === "approve" || action === "sensitive")
        .map((action) => `${app.code}:${feature}:${action}`),
    ),
  );
  assert.deepEqual(specialActions, [
    "platform:subscription:approve",
    "school:student:sensitive",
    "school:teacher:sensitive",
    "school:transfer:approve",
  ]);
});

test("代理商授权上限只包含四类学校数据的常用动作", () => {
  assert.equal(agentDelegablePermissions.length, 20);
  assert(agentDelegablePermissions.every((code) => code.startsWith("school:")));
  assert(!agentDelegablePermissions.some((code) => code.endsWith(":delete")));
  assert(
    !agentDelegablePermissions.some((code) => code.endsWith(":sensitive")),
  );
});

test("声明全部内置角色且授权引用有效模块", () => {
  assert.equal(presetRoles.length, 18);
  assert.equal(new Set(presetRoles.map(({ code }) => code)).size, 18);
  for (const role of presetRoles) {
    for (const [appCode, grants] of Object.entries(role.grants)) {
      assert(appCode in appRegistry);
      for (const featureCode of Object.keys(grants))
        assert(featureCode in appRegistry[appCode].features);
    }
  }
});

test("权限错误码完整进入统一错误表", () => {
  assert.deepEqual(
    Object.keys(permissionErrors).map(Number),
    [11101, 11102, 11103, 11104, 11105, 11106],
  );
});

test("跳绳应用声明三个功能模块与预置角色档位", () => {
  assert.deepEqual(Object.keys(appRegistry.rope.features), [
    "device",
    "session",
    "competition",
  ]);
  assert.deepEqual(appRegistry.rope.features.device.actions, [
    "view",
    "create",
    "update",
    "delete",
    "bind",
  ]);
  assert.deepEqual(appRegistry.rope.features.session.actions, [
    "view",
    "create",
    "update",
    "control",
    "submit",
    "sync_score",
  ]);
  assert.deepEqual(appRegistry.rope.features.competition.actions, [
    "view",
    "create",
    "update",
    "control",
    "publish",
  ]);
  const role = (code) => presetRoles.find((r) => r.code === code);
  // 学校管理员与超级管理员全管理
  assert.equal(role("school-admin").grants.rope.device.level, "manage");
  assert.equal(role("company-super-admin").grants.rope.session.level, "manage");
  // 体育教师/班主任：设备仅 view+bind（自定义，不含台账增删改），课堂与 PK 管理档
  for (const code of ["teacher-pe", "teacher-head"]) {
    assert.deepEqual(role(code).grants.rope.device, {
      level: "custom",
      actions: ["view", "bind"],
    });
    assert.equal(role(code).grants.rope.session.level, "manage");
    assert.equal(role(code).grants.rope.competition.level, "manage");
  }
  // 学生：个人绳绑定 + 本人上报；家长：只读
  assert.deepEqual(role("student").grants.rope.session, {
    level: "custom",
    actions: ["view", "submit"],
  });
  assert.deepEqual(role("parent").grants.rope.competition, {
    level: "custom",
    actions: ["view"],
  });
});

test("跳绳错误码完整进入统一错误表", async () => {
  const { ropeErrors, apiErrors } = await import("../dist/index.js");
  assert.deepEqual(
    Object.keys(ropeErrors).map(Number),
    [20701, 20702, 20703, 20704, 20705, 20706, 20707, 20708],
  );
  for (const code of Object.keys(ropeErrors)) {
    assert.equal(apiErrors[code].status, ropeErrors[code].status);
  }
});
