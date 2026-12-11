import {
  agentGrantMutationResultSchema,
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  apiResponseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;

beforeAll(async () => {
  f = await roleManagementFixture(false);
  await f.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date,status,is_current) VALUES($1,'当前学年',now()-interval '30 days',now()+interval '300 days','current',true)",
    [v7()],
  );
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

const overview = (query = "") => `/platform/agent-grants${query}`;
const schoolGrants = (schoolId: string, id?: string) =>
  `/schools/${schoolId}/agent-grants${id ? `/${id}` : ""}`;

async function denied(r: Response, status: number, code: number) {
  expect(r.status).toBe(status);
  expect(apiResponseSchema.parse(await r.json()).code).toBe(code);
}

/** 公司侧只读/管理档位角色：grant 功能用 view 或 manage，其余功能明确为 none。 */
async function overviewRole(
  actor: { identityId: string; orgId: string },
  level: "none" | "view" | "manage",
  scope: "all" | "personal" = "all",
) {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id)
     SELECT $1,'custom','company',$2,$1::uuid::text,'授权总览测试角色',$3,id FROM public.roles WHERE code='company-super-admin'`,
    [id, actor.orgId, scope],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level)
     SELECT $1,app_code,code,CASE WHEN app_code='platform' AND code='grant' THEN $2 ELSE 'none' END FROM public.features`,
    [id, level],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    actor.identityId,
    id,
  ]);
  return id;
}

async function createGrant(
  schoolId: string,
  agentId: string,
  validToDays = 60,
  token?: string,
) {
  const r = await f.request(
    schoolGrants(schoolId),
    "POST",
    {
      agentId,
      permissions: ["school:class:view"],
      validTo: new Date(Date.now() + validToDays * 86400_000).toISOString(),
      version: 0,
    },
    token,
  );
  expect(r.status).toBe(201);
  return successResponseSchema(agentGrantMutationResultSchema).parse(
    await r.json(),
  ).data;
}

async function list(query = "", token?: string) {
  const r = await f.request(overview(query), "GET", undefined, token);
  expect(r.status).toBe(200);
  return successResponseSchema(agentGrantOverviewListSchema).parse(
    await r.json(),
  ).data;
}

it("公司全量范围可跨校查看授权总览并按学校、代理商与状态筛选", async () => {
  const schoolA = await f.seed("school", "school-admin"),
    schoolB = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    schoolA.orgId,
    "总览甲学校",
  ]);
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    agent.orgId,
    "总览代理商",
  ]);
  const active = await createGrant(schoolA.orgId, agent.orgId, 60);
  const other = await createGrant(schoolB.orgId, agent.orgId, 60);
  const reader = await f.seed("company", null);
  await overviewRole(reader, "view");

  const all = await list("", reader.token);
  const ids = all.items.map((item) => item.id);
  expect(ids).toContain(active.id);
  expect(ids).toContain(other.id);
  expect(all.items.find((item) => item.id === active.id)).toMatchObject({
    schoolId: schoolA.orgId,
    schoolName: "总览甲学校",
    agentId: agent.orgId,
    agentName: "总览代理商",
    status: "active",
    allowedActions: [],
  });

  const bySchoolKeyword = await list(
    `?keyword=${encodeURIComponent("总览甲")}`,
    reader.token,
  );
  expect(bySchoolKeyword.items.map((item) => item.id)).toEqual([active.id]);
  const byAgentKeyword = await list(
    `?keyword=${encodeURIComponent("总览代理")}`,
    reader.token,
  );
  expect(byAgentKeyword.items.map((item) => item.id).sort()).toEqual(
    [active.id, other.id].sort(),
  );
  const byAgentId = await list(`?agentId=${agent.orgId}`, reader.token);
  expect(byAgentId.items.map((item) => item.id).sort()).toEqual(
    [active.id, other.id].sort(),
  );
  const bySchoolId = await list(`?schoolId=${schoolB.orgId}`, reader.token);
  expect(bySchoolId.items.map((item) => item.id)).toEqual([other.id]);
  const byStatus = await list("?status=active", reader.token);
  expect(byStatus.items.map((item) => item.id)).toContain(active.id);
});

it("有限个人范围只返回负责学校，范围外学校不泄露", async () => {
  const schoolA = await f.seed("school", "school-admin"),
    schoolB = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  const inScope = await createGrant(schoolA.orgId, agent.orgId, 60);
  const outScope = await createGrant(schoolB.orgId, agent.orgId, 60);
  const reader = await f.seed("company", null);
  await overviewRole(reader, "view", "personal");
  await f.pool.query(
    "INSERT INTO public.identity_scopes(identity_id,scope_type,scope_value) VALUES($1,'school',$2)",
    [reader.identityId, schoolA.orgId],
  );

  const visible = await list("", reader.token);
  expect(visible.items.map((item) => item.id)).toContain(inScope.id);
  expect(visible.items.map((item) => item.id)).not.toContain(outScope.id);
  expect(visible.items.every((item) => item.schoolId === schoolA.orgId)).toBe(
    true,
  );
});

it("无查看权限、非公司身份均拒绝；导出能力不从查看推断", async () => {
  const noGrant = await f.seed("company", null);
  await overviewRole(noGrant, "none");
  await denied(
    await f.request(overview(), "GET", undefined, noGrant.token),
    403,
    11101,
  );
  await denied(
    await f.request(`${overview()}/options`, "GET", undefined, noGrant.token),
    403,
    11101,
  );

  const school = await f.seed("school", "school-admin");
  await denied(
    await f.request(overview(), "GET", undefined, school.token),
    403,
    11101,
  );

  const reader = await f.seed("company", null);
  await overviewRole(reader, "view");
  const viewOptions = successResponseSchema(
    agentGrantOverviewOptionsSchema,
  ).parse(
    await (
      await f.request(`${overview()}/options`, "GET", undefined, reader.token)
    ).json(),
  ).data;
  expect(viewOptions).toEqual({ canExport: false });

  const manager = await f.seed("company", null);
  await overviewRole(manager, "manage");
  const manageOptions = successResponseSchema(
    agentGrantOverviewOptionsSchema,
  ).parse(
    await (
      await f.request(`${overview()}/options`, "GET", undefined, manager.token)
    ).json(),
  ).data;
  expect(manageOptions).toEqual({ canExport: true });
});

it("过期与收回状态在总览中如实展示且不可写", async () => {
  const school = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  const created = await createGrant(school.orgId, agent.orgId, 60);
  // 建好有效授权后再把到期日改到过去，模拟真实过期记录。
  await f.pool.query(
    "UPDATE public.agent_school_grants SET valid_from=now()-interval '10 days', valid_to=now()-interval '1 day' WHERE id=$1",
    [created.id],
  );
  const expired = { ...created, status: "expired" as const };
  const reader = await f.seed("company", null);
  await overviewRole(reader, "view");
  const expiredList = await list("?status=expired", reader.token);
  expect(expiredList.items.map((item) => item.id)).toContain(expired.id);
  expect(expiredList.items.find((item) => item.id === expired.id)?.status).toBe(
    "expired",
  );

  const revoked = await successResponseSchema(
    agentGrantMutationResultSchema,
  ).parse(
    await (
      await f.request(
        `${schoolGrants(school.orgId, expired.id)}/revoke`,
        "POST",
        { reason: "合作结束", version: expired.version },
      )
    ).json(),
  ).data;
  expect(revoked.status).toBe("revoked");
  const revokedList = await list("?status=revoked", reader.token);
  const row = revokedList.items.find((item) => item.id === expired.id);
  expect(row).toMatchObject({
    status: "revoked",
    revokeReason: "合作结束",
    allowedActions: [],
  });
});
