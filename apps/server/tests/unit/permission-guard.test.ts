import "reflect-metadata";
import type { ExecutionContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ClsModule, ClsService } from "nestjs-cls";
import { beforeAll, describe, expect, it } from "vitest";
import { ApiException } from "../../src/api-response.js";
import {
  FEATURE_TOGGLE_POLICY,
  PermissionGuard,
  RequireAnyPermissions,
  RequirePermissions,
} from "../../src/core/permission.guard.js";

@RequirePermissions("platform:org:view")
class ProtectedController {
  @RequirePermissions("platform:org:create", "platform:org:update")
  write() {}
  list() {}
}
@RequirePermissions("platform:org:view")
@RequireAnyPermissions("org:audit:view", "system:audit:view")
class AlternativeController {
  @RequireAnyPermissions("org:role:view", "system:preset-role:view")
  read() {}
}
class GlobalController {
  read() {}
}
let guard: PermissionGuard;
let cls: ClsService;
beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [ClsModule.forRoot()],
    providers: [PermissionGuard],
  }).compile();
  guard = module.get(PermissionGuard);
  cls = module.get(ClsService);
});
const route = (
  controller:
    | typeof ProtectedController
    | typeof GlobalController
    | typeof AlternativeController,
  handler: () => void,
) =>
  ({
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ params: {} }) }),
  }) as unknown as ExecutionContext;
const write = route(ProtectedController, ProtectedController.prototype.write);
const list = route(ProtectedController, ProtectedController.prototype.list);
const context = (...permissions: string[]) => ({
  identityContext: {
    permissions: new Map(permissions.map((code) => [code, "personal"])),
  },
});

describe("功能权限守卫", () => {
  it("未声明功能权限的全局接口交由身份鉴权处理", async () => {
    await cls.runWith({}, () =>
      expect(
        guard.canActivate(
          route(GlobalController, GlobalController.prototype.read),
        ),
      ).resolves.toBe(true),
    );
  });
  it("有权限标记但缺少已验证上下文时拒绝访问", async () => {
    await cls.runWith({}, () =>
      expect(guard.canActivate(list)).rejects.toMatchObject({ code: 11101 }),
    );
  });
  it("类上的权限要求适用于没有方法标记的接口", async () => {
    await cls.runWith(context("platform:org:view"), () =>
      expect(guard.canActivate(list)).resolves.toBe(true),
    );
    await cls.runWith(context("platform:org:create"), () =>
      expect(guard.canActivate(list)).rejects.toMatchObject({ code: 11101 }),
    );
  });
  it("类和方法要求累加，缺任意一个都不能放行", async () => {
    const required = [
      "platform:org:view",
      "platform:org:create",
      "platform:org:update",
    ];
    for (const omitted of required) {
      await cls.runWith(
        context(...required.filter((code) => code !== omitted)),
        () =>
          expect(guard.canActivate(write)).rejects.toMatchObject({
            code: 11101,
          }),
      );
    }
    await cls.runWith(context(...required), () =>
      expect(guard.canActivate(write)).resolves.toBe(true),
    );
  });
});

it("任一权限组可择一满足，类与方法各组和固定权限都不能被绕过", async () => {
  const target = route(
    AlternativeController,
    AlternativeController.prototype.read,
  );
  for (const granted of [
    ["platform:org:view", "org:audit:view", "org:role:view"],
    ["platform:org:view", "system:audit:view", "system:preset-role:view"],
  ])
    await cls.runWith(context(...granted), () =>
      expect(guard.canActivate(target)).resolves.toBe(true),
    );
  for (const granted of [
    [],
    ["org:audit:view", "org:role:view"],
    ["platform:org:view", "org:audit:view"],
    ["platform:org:view", "org:role:view"],
  ])
    await cls.runWith(context(...granted), () =>
      expect(guard.canActivate(target)).rejects.toMatchObject({ code: 11101 }),
    );
});

it("任一权限组配合功能开关保持 OR 语义，且同时校验类级与方法级所有权限组", async () => {
  const disabled = new Set<string>(["org:audit:view"]);
  const toggleModule = await Test.createTestingModule({
    imports: [ClsModule.forRoot()],
    providers: [
      PermissionGuard,
      {
        provide: FEATURE_TOGGLE_POLICY,
        useValue: {
          async assertEnabled(_actor: unknown, permissions: string[]) {
            for (const code of permissions) {
              if (disabled.has(code)) throw new ApiException(13007);
            }
          },
        },
      },
    ],
  }).compile();
  const toggleGuard = toggleModule.get(PermissionGuard);
  const toggleCls = toggleModule.get(ClsService);
  const target = route(
    AlternativeController,
    AlternativeController.prototype.read,
  );

  // 关闭 org:audit:view 不影响拥有 system:audit:view 的调用方
  await toggleCls.runWith(
    context(
      "platform:org:view",
      "system:audit:view",
      "system:preset-role:view",
    ),
    () => expect(toggleGuard.canActivate(target)).resolves.toBe(true),
  );

  // 仅拥有被关闭项时拒绝并返回 13007
  await toggleCls.runWith(
    context("platform:org:view", "org:audit:view", "org:role:view"),
    () =>
      expect(toggleGuard.canActivate(target)).rejects.toMatchObject({
        code: 13007,
      }),
  );

  // 方法级第二权限组（alternatives[1]）关闭时也不能被静默跳过
  disabled.add("org:role:view");
  await toggleCls.runWith(
    context("platform:org:view", "system:audit:view", "org:role:view"),
    () =>
      expect(toggleGuard.canActivate(target)).rejects.toMatchObject({
        code: 13007,
      }),
  );
});
