import "reflect-metadata";
import { Controller, Get, Post } from "@nestjs/common";
import {
  agentGrantListSchema,
  agentGrantMutationResultSchema,
  agentGrantOptionsSchema,
  apiResponseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RequirePermissions } from "../../src/core/permission.guard.js";
import { SchoolScoped } from "../../src/core/school-scoped.js";
import { Idempotent } from "../../src/idempotency.js";
import { ScopeService } from "../../src/modules/platform/scope/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

@Controller("api/v1/schools/:schoolId/grant-check")
@SchoolScoped()
class GrantCheckController {
  @Get()
  @RequirePermissions("school:class:view")
  view() {
    return { entered: true };
  }
  @Post()
  @RequirePermissions("school:class:create")
  @Idempotent("test.agent-grant", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  create() {
    return { created: true };
  }
}

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture(false, undefined, [GrantCheckController]);
  await f.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date,status,is_current) VALUES($1,'当前学年',now()-interval '30 days',now()+interval '300 days','current',true)",
    [v7()],
  );
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

const grants = (schoolId: string, id?: string) =>
  `/schools/${schoolId}/agent-grants${id ? `/${id}` : ""}`;
const revoke = (schoolId: string, id: string) =>
  `${grants(schoolId, id)}/revoke`;
const proxy = (schoolId: string) => `/schools/${schoolId}/grant-check`;
async function denied(r: Response, status: number, code: number) {
  expect(r.status).toBe(status);
  expect(apiResponseSchema.parse(await r.json()).code).toBe(code);
}
async function grantRole(actor: { identityId: string; orgId: string }) {
  const id = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','agent',$2,$1::uuid::text,'代理测试角色','all',id FROM public.roles WHERE code='agent-admin'",
    [id, actor.orgId],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code='class' THEN 'manage' ELSE 'none' END FROM public.features",
    [id],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    actor.identityId,
    id,
  ]);
}
async function result(r: Response, status = 201) {
  expect(r.status).toBe(status);
  return successResponseSchema(agentGrantMutationResultSchema).parse(
    await r.json(),
  ).data;
}

it("授权到期日必填且不晚于当前学年；撤销与到期后下一次请求即不可见", async () => {
  const school = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await grantRole(agent);
  const within = new Date(Date.now() + 60 * 86400_000).toISOString();
  const beyond = new Date(Date.now() + 400 * 86400_000).toISOString();

  // 未授权：有角色也不能进入。
  await denied(
    await f.request(proxy(school.orgId), "GET", undefined, agent.token),
    404,
    90004,
  );
  // 不填到期日被拒绝。
  await denied(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      version: 0,
    }),
    400,
    90001,
  );
  // 到期日晚于当前学年结束被拒绝。
  await denied(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo: beyond,
      version: 0,
    }),
    400,
    90001,
  );
  // 正常授权后按授权上限放行查看。
  const created = await result(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo: within,
      version: 0,
    }),
  );
  expect(created).toMatchObject({ status: "active", version: 0 });
  expect(
    (await f.request(proxy(school.orgId), "GET", undefined, agent.token))
      .status,
  ).toBe(200);
  // 授权上限之外的写入仍是 11101，不能因查看放行。
  await denied(
    await f.request(proxy(school.orgId), "POST", {}, agent.token),
    403,
    11101,
  );
  // 同一代理商重复未撤销授权被拒绝。
  await denied(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo: within,
      version: 0,
    }),
    400,
    90001,
  );
  // 乐观锁版本不一致。
  await denied(
    await f.request(grants(school.orgId, created.id), "PATCH", {
      permissions: ["school:class:view"],
      validTo: within,
      version: 99,
    }),
    409,
    90002,
  );
  // 收回必须填原因。
  await denied(
    await f.request(revoke(school.orgId, created.id), "POST", {
      reason: "",
      version: 0,
    }),
    400,
    90001,
  );
});

it("撤销后授权立即失效，可再次授权且列表状态正确；跨校与越权不可见", async () => {
  const school = await f.seed("school", "school-admin"),
    other = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await grantRole(agent);
  const within = new Date(Date.now() + 60 * 86400_000).toISOString();
  const created = await result(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view", "school:class:create"],
      validTo: within,
      version: 0,
    }),
  );
  // 授权含写入，放行创建；跨校仍 404。
  expect(
    (await f.request(proxy(school.orgId), "POST", {}, agent.token)).status,
  ).toBe(201);
  await denied(
    await f.request(proxy(other.orgId), "GET", undefined, agent.token),
    404,
    90004,
  );
  const revoked = await result(
    await f.request(revoke(school.orgId, created.id), "POST", {
      reason: "合作结束",
      version: 0,
    }),
  );
  expect(revoked).toMatchObject({ status: "revoked" });
  await denied(
    await f.request(proxy(school.orgId), "GET", undefined, agent.token),
    404,
    90004,
  );
  // 撤销后可重新授权，列表按状态过滤。
  const again = await result(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo: within,
      version: 0,
    }),
  );
  const r = await f.request(
    grants(school.orgId) + "?status=active",
    "GET",
    undefined,
    undefined,
  );
  expect(r.status).toBe(200);
  const list = successResponseSchema(agentGrantListSchema).parse(
    await r.json(),
  ).data;
  expect(list.items.map((item) => item.id)).toEqual([again.id]);
  expect(list.items[0]).toMatchObject({
    agentId: agent.orgId,
    status: "active",
    allowedActions: ["update", "revoke"],
  });
  const revokedList = successResponseSchema(agentGrantListSchema).parse(
    await (
      await f.request(
        grants(school.orgId) + "?status=revoked",
        "GET",
        undefined,
        undefined,
      )
    ).json(),
  ).data;
  expect(revokedList.items.map((item) => item.id)).toEqual([created.id]);
});

it("授权向导候选代理商来自真实组织，到期日上限取当前学年结束", async () => {
  const school = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null),
    disabled = await f.seed("agent", null);
  await f.pool.query("UPDATE public.orgs SET status=0 WHERE id=$1", [
    disabled.orgId,
  ]);
  const options = successResponseSchema(agentGrantOptionsSchema).parse(
    await (await f.request(`${grants(school.orgId)}/options`, "GET")).json(),
  ).data;
  const ids = options.agents.map((item) => item.id);
  expect(ids).toContain(agent.orgId);
  expect(ids).not.toContain(disabled.orgId);
  expect(options.validToMax).not.toBeNull();
  expect(options.canCreate).toBe(true);
});

it("到期授权不再放行；缺权限的学校者不能管理授权", async () => {
  const school = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await grantRole(agent);
  // 已过期的授权不进入有效集合。
  const expired = await result(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validFrom: new Date(Date.now() - 10 * 86400_000).toISOString(),
      validTo: new Date(Date.now() - 86400_000).toISOString(),
      version: 0,
    }),
  );
  expect(expired.status).toBe("expired");
  await denied(
    await f.request(proxy(school.orgId), "GET", undefined, agent.token),
    404,
    90004,
  );
  // 有角色但没有 agent-grant 权限的学校成员不能创建授权。
  const reader = await f.seed("school", null, school.orgId);
  await denied(
    await f.request(
      grants(school.orgId),
      "POST",
      {
        agentId: agent.orgId,
        permissions: ["school:class:view"],
        validTo: new Date(Date.now() + 30 * 86400_000).toISOString(),
        version: 0,
      },
      reader.token,
    ),
    403,
    11101,
  );
  expect(reader.identityId).toBeTruthy();
});

it("范围服务把代理商外边界限制为有效授权学校，授权变化后立即重算", async () => {
  const school = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await grantRole(agent);
  const scopes = f.app.get(ScopeService);
  const created = await result(
    await f.request(grants(school.orgId), "POST", {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo: new Date(Date.now() + 30 * 86400_000).toISOString(),
      version: 0,
    }),
  );
  await expect(
    scopes.resolve(agent.identityId, "school:class:view"),
  ).resolves.toEqual({ kind: "schools", schoolIds: [school.orgId] });
  await result(
    await f.request(revoke(school.orgId, created.id), "POST", {
      reason: "合作结束",
      version: 0,
    }),
  );
  await expect(
    scopes.resolve(agent.identityId, "school:class:view"),
  ).resolves.toEqual({ kind: "schools", schoolIds: [] });
});
