import "reflect-metadata";
import { Controller, Get, Post } from "@nestjs/common";
import { apiResponseSchema } from "@smart-sport/contracts";
import {
  calendarDays,
  shanghaiDate,
  shanghaiInstant,
} from "@smart-sport/domain";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  RequireAnyPermissions,
  RequirePermissions,
} from "../../src/core/permission.guard.js";
import { SchoolScoped } from "../../src/core/school-scoped.js";
import { Idempotent } from "../../src/idempotency.js";
import { IdentityContextService } from "../../src/modules/platform/identity-context/index.js";
import { SchoolAccessService } from "../../src/modules/school/access/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let writes = 0;
@Controller("api/v1/schools/:schoolId/access-check")
@SchoolScoped()
class AccessCheckController {
  @Get()
  @RequirePermissions("school:class:view")
  view() {
    return { entered: true };
  }
  @Post()
  @RequirePermissions("school:class:create")
  @Idempotent("test.school-access", (context) => {
    const request = context.switchToHttp().getRequest<{
      auth: { identityId: string };
      params: { schoolId: string };
    }>();
    return `${request.auth.identityId}:${request.params.schoolId.toLowerCase()}`;
  })
  create() {
    writes++;
    return { created: true };
  }
  @Get("export")
  @RequirePermissions("school:student:export")
  export() {
    return { exported: true };
  }
  @Get("any")
  @RequireAnyPermissions("school:student:update", "school:class:view")
  any() {
    return { entered: true };
  }
}
@Controller("api/v1/schools/:schoolId/access-groups")
@SchoolScoped()
@RequireAnyPermissions("school:class:view", "school:student:view")
class AccessGroupsController {
  @Get()
  @RequireAnyPermissions("school:class:create", "school:student:update")
  groups() {
    return { entered: true };
  }
}
let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture(false, undefined, [
    AccessCheckController,
    AccessGroupsController,
  ]);
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
const url = (id: string, suffix = "") => `/schools/${id}/access-check${suffix}`;
async function denied(r: Response, status: number, code: number) {
  expect(r.status).toBe(status);
  expect(apiResponseSchema.parse(await r.json()).code).toBe(code);
}
async function role(
  actor: { identityId: string; orgId: string },
  type: string,
  scope: string,
  feature = "class",
  level = "view",
) {
  const id = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom',$2,$3,$1::uuid::text,'访问测试角色',$4,id FROM public.roles WHERE code=$5",
    [
      id,
      type,
      actor.orgId,
      scope,
      type === "company"
        ? "company-super-admin"
        : type === "bureau"
          ? "bureau-admin"
          : type === "school"
            ? "school-admin"
            : "agent-admin",
    ],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code=$2 THEN $3 ELSE 'none' END FROM public.features",
    [id, feature, level],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    actor.identityId,
    id,
  ]);
  return id;
}
async function period(schoolId: string, days: number, grace = 2) {
  const today = shanghaiDate(new Date());
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=$2,service_end=$3,grace_days=$4 WHERE school_id=$1",
    [
      schoolId,
      shanghaiInstant(calendarDays(today, -30)),
      shanghaiInstant(calendarDays(today, days)),
      grace,
    ],
  );
  await f.pool.query(
    "UPDATE public.school_apps SET start_date=$2,end_date=$3 WHERE school_id=$1",
    [
      schoolId,
      shanghaiInstant(calendarDays(today, -30)),
      shanghaiInstant(calendarDays(today, days)),
    ],
  );
}

it("学校身份只进本校；缺功能权限403、跨校或非法学校404、账号级令牌401", async () => {
  const a = await f.seed("school", "school-admin"),
    b = await f.seed("school", "school-admin");
  expect(
    (await f.request(url(a.orgId), "GET", undefined, a.token)).status,
  ).toBe(200);
  expect(
    (await f.request(url(a.orgId.toUpperCase()), "GET", undefined, a.token))
      .status,
  ).toBe(200);
  for (const id of [b.orgId, v7(), "invalid"])
    await denied(
      await f.request(url(id), "GET", undefined, a.token),
      404,
      90004,
    );
  const reader = await f.seed("school", null, a.orgId);
  await denied(
    await f.request(url(a.orgId), "GET", undefined, reader.token),
    403,
    11101,
  );
  expect(
    (await f.request(url(a.orgId), "GET", undefined, a.account)).status,
  ).toBe(401);
});

it("公司每个动作独立检查范围，查看全校不能扩大创建；额外负责变更立即生效", async () => {
  const target = await f.seed("school", "school-admin"),
    actor = await f.seed("company", null);
  await role(actor, "company", "all", "class", "view");
  await role(actor, "company", "personal", "class", "edit");
  expect(
    (await f.request(url(target.orgId), "GET", undefined, actor.token)).status,
  ).toBe(200);
  const before = writes;
  await denied(
    await f.request(url(target.orgId), "POST", {}, actor.token),
    404,
    90004,
  );
  expect(writes).toBe(before);
  await f.pool.query(
    "INSERT INTO public.identity_scopes VALUES($1,'school',$2)",
    [actor.identityId, target.orgId],
  );
  expect(
    (await f.request(url(target.orgId), "POST", {}, actor.token)).status,
  ).toBe(201);
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [actor.identityId],
  );
  await denied(
    await f.request(url(target.orgId), "POST", {}, actor.token),
    404,
    90004,
  );
});

it("教育局只能访问辖区学校，代理商有角色和额外范围仍不能跳过授权", async () => {
  const own = await f.seed("school", "school-admin"),
    outside = await f.seed("school", "school-admin");
  await f.pool.query(
    "INSERT INTO public.regions(code,name,level,path) VALUES('980000','外省',1,'980000')",
  );
  await f.pool.query(
    "UPDATE public.orgs SET region_code='980000' WHERE id=$1",
    [outside.orgId],
  );
  const bureau = await f.seed("bureau", null);
  await role(bureau, "bureau", "all");
  expect(
    (await f.request(url(own.orgId), "GET", undefined, bureau.token)).status,
  ).toBe(200);
  await denied(
    await f.request(url(outside.orgId), "GET", undefined, bureau.token),
    404,
    90004,
  );
  const agent = await f.seed("agent", null);
  await role(agent, "agent", "all");
  await f.pool.query(
    "INSERT INTO public.identity_scopes VALUES($1,'school',$2)",
    [agent.identityId, own.orgId],
  );
  await denied(
    await f.request(url(own.orgId), "GET", undefined, agent.token),
    404,
    90004,
  );
});

it("应用未开通、宽限期写入、服务停用分别拒绝；宽限查看和到期学校管理员导出保留", async () => {
  const school = await f.seed("school", "school-admin");
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now() WHERE school_id=$1 AND app_code='school'",
    [school.orgId],
  );
  await denied(await f.request(url(school.orgId)), 403, 13001);
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=NULL WHERE school_id=$1 AND app_code='school'",
    [school.orgId],
  );
  await period(school.orgId, -1);
  expect(
    (await f.request(url(school.orgId), "GET", undefined, school.token)).status,
  ).toBe(200);
  await denied(
    await f.request(url(school.orgId), "POST", {}, school.token),
    403,
    13002,
  );
  await period(school.orgId, -3);
  await denied(await f.request(url(school.orgId)), 403, 13003);
  await denied(
    await f.request(url(school.orgId), "GET", undefined, school.token),
    403,
    13003,
  );
  expect(
    (
      await f.request(
        url(school.orgId, "/export"),
        "GET",
        undefined,
        school.token,
      )
    ).status,
  ).toBe(200);
  const employee = await f.seed("school", null, school.orgId);
  await role(employee, "school", "all", "student", "manage");
  await denied(
    await f.request(
      url(school.orgId, "/export"),
      "GET",
      undefined,
      employee.token,
    ),
    403,
    13003,
  );
  // 应用元数据保留原状态查询入口，但不因此开放业务查看。
  expect(
    (
      await f.request(
        `/schools/${school.orgId}/apps`,
        "GET",
        undefined,
        school.token,
      )
    ).status,
  ).toBe(200);
});

it("任一权限必须同时满足目标校范围和服务规则，类与方法上的权限组分别累加", async () => {
  const school = await f.seed("school", "school-admin"),
    actor = await f.seed("company", null);
  await role(actor, "company", "all", "student", "edit");
  await role(actor, "company", "personal", "class", "view");
  await period(school.orgId, -1);
  // 学生修改在本校可见但宽限只读；班级查看可读却不在范围，不能拼成放行。
  await denied(
    await f.request(url(school.orgId, "/any"), "GET", undefined, actor.token),
    403,
    13002,
  );
  await f.pool.query(
    "INSERT INTO public.identity_scopes VALUES($1,'school',$2)",
    [actor.identityId, school.orgId],
  );
  expect(
    (await f.request(url(school.orgId, "/any"), "GET", undefined, actor.token))
      .status,
  ).toBe(200);
  // 第一组的查看通过不能代替第二组的写入。
  await denied(
    await f.request(
      `/schools/${school.orgId}/access-groups`,
      "GET",
      undefined,
      actor.token,
    ),
    403,
    13002,
  );
});

it("学校范围撤销先于幂等重放，不能重放旧成功结果或再次执行写入", async () => {
  const school = await f.seed("school", "school-admin"),
    actor = await f.seed("company", null);
  await role(actor, "company", "personal", "class", "edit");
  await f.pool.query(
    "INSERT INTO public.identity_scopes VALUES($1,'school',$2)",
    [actor.identityId, school.orgId],
  );
  const key = v7();
  expect(
    (await f.request(url(school.orgId), "POST", {}, actor.token, key)).status,
  ).toBe(201);
  const before = writes;
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [actor.identityId],
  );
  await denied(
    await f.request(url(school.orgId), "POST", {}, actor.token, key),
    404,
    90004,
  );
  expect(writes).toBe(before);
});

it("学校停用或删除后外部访问404，不借服务状态泄露边界外学校", async () => {
  const school = await f.seed("school", "school-admin");
  await f.pool.query("UPDATE public.orgs SET status=0 WHERE id=$1", [
    school.orgId,
  ]);
  await denied(await f.request(url(school.orgId)), 404, 90004);
  await f.pool.query(
    "UPDATE public.orgs SET status=1,deleted_at=now() WHERE id=$1",
    [school.orgId],
  );
  await denied(await f.request(url(school.orgId)), 404, 90004);
});

it("校验期间权限变化重读，持续变化503而不放行旧范围", async () => {
  const school = await f.seed("school", "school-admin"),
    actor = await f.seed("company", null);
  await role(actor, "company", "personal");
  await f.pool.query(
    "INSERT INTO public.identity_scopes VALUES($1,'school',$2)",
    [actor.identityId, school.orgId],
  );
  const contexts = f.app.get(IdentityContextService),
    service = f.app.get(SchoolAccessService);
  const context = await contexts.load(actor.identityId);
  const original = contexts.isCurrent.bind(contexts);
  const check = vi
    .spyOn(contexts, "isCurrent")
    .mockImplementationOnce(async () => {
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return false;
    })
    .mockImplementation(original);
  await expect(
    service.authorize(context, school.orgId, {
      kind: "business",
      method: "GET",
      required: ["school:class:view"],
      alternatives: [],
    }),
  ).rejects.toMatchObject({ code: 90004 });
  check.mockRestore();
  vi.spyOn(contexts, "isCurrent").mockResolvedValue(false);
  await expect(
    service.authorize(context, school.orgId, {
      kind: "business",
      method: "GET",
      required: ["school:class:view"],
      alternatives: [],
    }),
  ).rejects.toMatchObject({ status: 503 });
});
