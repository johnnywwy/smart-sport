import assert from "node:assert/strict";
import test from "node:test";
import {
  appRegistry,
  availableModulesSchema,
  moduleDefinitions,
  moduleMenusQuerySchema,
  moduleMenusSchema,
  moduleNavigationExamples,
  navigationMenusQuerySchema,
} from "../dist/index.js";

test("三个模块使用现有权限功能，菜单名、路径和分组符合新版规格", () => {
  assert.deepEqual(
    moduleDefinitions.map(({ code }) => code),
    ["base", "rope", "platform-admin"],
  );
  assert.deepEqual(moduleDefinitions[2].identityTypes, ["company"]);
  assert.equal(
    moduleDefinitions[0].groups.flatMap(({ menus }) => menus).length,
    16,
  );
  assert.equal(
    moduleDefinitions[1].groups.flatMap(({ menus }) => menus).length,
    3,
  );
  assert.equal(
    moduleDefinitions[2].groups.flatMap(({ menus }) => menus).length,
    12,
  );
  for (const module of moduleDefinitions) {
    for (const group of module.groups) {
      assert.equal(group.name.length, 4);
      for (const menu of group.menus) {
        assert.notEqual(menu.key, "workbench");
        for (const { app, feature } of menu.features) {
          assert.ok(
            appRegistry[app].features[feature].actions.includes("view"),
          );
        }
      }
    }
  }
});

test("智能跳绳模块引用 rope 三个功能，路径位于模块内", () => {
  const rope = moduleDefinitions[1];
  assert.deepEqual(
    rope.groups.flatMap(({ menus }) =>
      menus.flatMap(({ features }) => features),
    ),
    [
      { app: "rope", feature: "device" },
      { app: "rope", feature: "session" },
      { app: "rope", feature: "competition" },
    ],
  );
  assert.deepEqual(
    rope.groups.flatMap(({ menus }) => menus.map(({ path }) => path)),
    ["/devices", "/sessions", "/competitions"],
  );
});

test("院系专业与教学班管理为独立菜单，体育教学拆为独立分组", () => {
  const school = moduleDefinitions[0].groups.find(
    (group) => group.key === "school",
  );
  assert.deepEqual(
    school.menus.map(({ key }) => key),
    [
      "schools",
      "colleges",
      "classes",
      "teaching-class",
      "students",
      "teachers",
    ],
  );
  const pe = moduleDefinitions[0].groups.find(
    (group) => group.key === "pe-teaching",
  );
  assert.deepEqual(
    pe.menus.map(({ key }) => key),
    ["sports", "scores"],
  );
  const colleges = school.menus.find(({ key }) => key === "colleges");
  assert.equal(colleges.name, "院系专业");
  assert.equal(colleges.path, "/colleges");
  assert.deepEqual(colleges.features, [{ app: "school", feature: "college" }]);
  const classes = school.menus.find(({ key }) => key === "classes");
  assert.deepEqual(classes.features, [{ app: "school", feature: "class" }]);
  const teachingClass = school.menus.find(
    ({ key }) => key === "teaching-class",
  );
  assert.deepEqual(teachingClass.features, [
    { app: "school", feature: "teaching-class" },
  ]);
  assert.equal(appRegistry.school.features.college.name, colleges.name);
});

test("谁能访问本校数据为授权记录分组内独立菜单，复用代理商授权查看权限", () => {
  const base = moduleDefinitions[0];
  const records = base.groups.find(({ key }) => key === "records");
  const accessors = records.menus.find(({ key }) => key === "accessors");
  assert.equal(accessors.name, "谁能访问本校数据");
  assert.equal(accessors.path, "/accessors");
  assert.deepEqual(accessors.features, [
    { app: "school", feature: "accessor" },
  ]);
});

test("模块查询拒绝旧应用参数、未知模块和混合参数", () => {
  assert.deepEqual(moduleMenusQuerySchema.parse({ module: "base" }), {
    module: "base",
  });
  for (const input of [
    { app: "school" },
    { module: "school" },
    { module: "base", app: "org" },
    {},
  ]) {
    assert.equal(moduleMenusQuerySchema.safeParse(input).success, false);
  }
});

test("模块响应示例有效，分组不可为空且模块必须有可见菜单", () => {
  assert.ok(
    availableModulesSchema.safeParse(moduleNavigationExamples.modules).success,
  );
  assert.ok(
    moduleMenusSchema.safeParse(moduleNavigationExamples.menus).success,
  );
  assert.equal(
    moduleMenusSchema.safeParse([
      { key: "school", name: "学校数据", sort: 0, children: [] },
    ]).success,
    false,
  );
  assert.equal(
    availableModulesSchema.safeParse([
      { ...moduleNavigationExamples.modules[0], menuCount: 0 },
    ]).success,
    false,
  );
});

test("迁移期菜单查询接受单一 app 或 module，拒绝混用", () => {
  assert.ok(navigationMenusQuerySchema.safeParse({ app: "school" }).success);
  assert.ok(navigationMenusQuerySchema.safeParse({ module: "base" }).success);
  assert.equal(navigationMenusQuerySchema.safeParse({}).success, false);
  assert.equal(
    navigationMenusQuerySchema.safeParse({ app: "school", module: "base" })
      .success,
    false,
  );
});

test("代理商授权总览是平台模块独立菜单，引用 grant 功能", () => {
  const platform = moduleDefinitions[2];
  const menu = platform.groups
    .flatMap(({ menus }) => menus)
    .find(({ key }) => key === "grant");
  assert.ok(menu);
  assert.equal(menu.name, "代理商授权总览");
  assert.equal(menu.path, "/agent-grants");
  assert.deepEqual(menu.features, [{ app: "platform", feature: "grant" }]);
});
