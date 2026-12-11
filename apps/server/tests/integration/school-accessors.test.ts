import "reflect-metadata";
import {
  apiResponseSchema,
  schoolAccessorListSchema,
  schoolAccessRecordListSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture(false);
  await f.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date,status,is_current) VALUES($1,'当前学年',now()-interval '30 days',now()+interval '300 days','current',true) ON CONFLICT DO NOTHING",
    [v7()],
  );
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

async function denied(r: Response, status: number, code: number) {
  expect(r.status).toBe(status);
  expect(apiResponseSchema.parse(await r.json()).code).toBe(code);
}
async function ok<T>(
  r: Response,
  schema: { parse: (v: unknown) => T },
): Promise<T> {
  expect(r.status).toBe(200);
  const body = successResponseSchema(schema as never).parse(await r.json());
  return body.data as T;
}

it("学校管理员可见公司与代理商外部人员及近30天记录，无 accessor 查看403，跨校404", async () => {
  const school = await f.seed("school", "school-admin");
  const company = await f.seed("company", "company-super-admin");
  const agent = await f.seed("agent", "agent-admin");
  // 给学校管理员补 accessor 查看：校内自定义角色授予该功能
  const roleId = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','school',$2,$1::uuid::text,'访问查看角色','all',id FROM public.roles WHERE code='school-admin'",
    [roleId, school.orgId],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code IN ('accessor','agent-grant') THEN 'view' ELSE 'none' END FROM public.features",
    [roleId],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    school.identityId,
    roleId,
  ]);
  const validTo = new Date(Date.now() + 60 * 86400_000).toISOString();
  const grantRes = await f.request(
    `/schools/${school.orgId}/agent-grants`,
    "POST",
    {
      agentId: agent.orgId,
      permissions: ["school:class:view", "school:student:update"],
      validTo,
      version: 0,
    },
    school.token,
  );
  expect(grantRes.status).toBe(201);

  const list = await ok(
    await f.request(
      `/schools/${school.orgId}/accessors?page=1&pageSize=50`,
      "GET",
      undefined,
      school.token,
    ),
    schoolAccessorListSchema,
  );
  const kinds = new Set(list.items.map((item) => item.kind));
  expect(kinds.has("company")).toBe(true);
  expect(kinds.has("agent")).toBe(true);
  const agentRow = list.items.find((item) => item.kind === "agent");
  expect(agentRow?.identityId).toBe(agent.identityId);
  expect(agentRow?.capabilities).toContain("class · 查看");
  expect(agentRow?.capabilities).toContain("student · 修改");
  const companyRow = list.items.find(
    (item) => item.identityId === company.identityId,
  );
  expect(companyRow?.organizationName).toBeTruthy();

  // 造一条近30天外部访问审计（公司身份）与一条本校审计，后者不应出现在外部记录。
  await f.pool.query(
    "INSERT INTO public.audit_logs(id,user_id,identity_id,org_id,school_id,action,target_type,target_id,changes,created_at) VALUES($1,$2,$3,$4,$5,'school.class.view','class',$6,'{}',now())",
    [
      v7(),
      company.userId,
      company.identityId,
      company.orgId,
      school.orgId,
      v7(),
    ],
  );
  await f.pool.query(
    "INSERT INTO public.audit_logs(id,user_id,identity_id,org_id,school_id,action,target_type,target_id,changes,created_at) VALUES($1,$2,$3,$4,$5,'school.profile.update','school_profile',$6,'{}',now())",
    [
      v7(),
      school.userId,
      school.identityId,
      school.orgId,
      school.orgId,
      school.orgId,
    ],
  );

  const records = await ok(
    await f.request(
      `/schools/${school.orgId}/accessors/records?page=1&pageSize=50`,
      "GET",
      undefined,
      school.token,
    ),
    schoolAccessRecordListSchema,
  );
  expect(records.items).toHaveLength(1);
  const only = records.items[0]!;
  expect(only.identityType).toBe("company");
  expect(only.sensitiveViewed).toBe(false);

  // 无 accessor 权限的另一所学校账号看不到（403），且不能借本校 token 看别校（404）。
  const other = await f.seed("school", "school-admin");
  const denyRoleId = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','school',$2,$1::uuid::text,'无访问权限角色','all',id FROM public.roles WHERE code='school-admin'",
    [denyRoleId, other.orgId],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,'none' FROM public.features",
    [denyRoleId],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    other.identityId,
    denyRoleId,
  ]);
  await f.pool.query(
    "DELETE FROM public.identity_roles WHERE identity_id=$1 AND role_id IN (SELECT id FROM public.roles WHERE code='school-admin')",
    [other.identityId],
  );
  await denied(
    await f.request(
      `/schools/${other.orgId}/accessors?page=1&pageSize=20`,
      "GET",
      undefined,
      other.token,
    ),
    403,
    11101,
  );
  await denied(
    await f.request(
      `/schools/${other.orgId}/accessors?page=1&pageSize=20`,
      "GET",
      undefined,
      school.token,
    ),
    404,
    90004,
  );
});
