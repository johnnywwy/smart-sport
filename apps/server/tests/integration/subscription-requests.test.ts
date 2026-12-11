import type { DataScopeOption } from "@smart-sport/contracts";
import {
  apiResponseSchema,
  schoolAppsSchema,
  subscriptionRequestOptionsSchema,
  subscriptionRequestSchema,
  subscriptionRequestsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { calendarDays, shanghaiDate } from "@smart-sport/domain";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolProfileFixture } from "../helpers/school-profiles.js";

let f: Awaited<ReturnType<typeof schoolProfileFixture>>;
const today = () => shanghaiDate(new Date());

beforeAll(async () => {
  f = await schoolProfileFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

async function denied(response: Response, status: number, code: number) {
  expect(response.status).toBe(status);
  expect(apiResponseSchema.parse(await response.json()).code).toBe(code);
}

/** 公司侧自定义角色：只开放服务与应用功能，避免继承超管的其他写权限。 */
async function subscriptionRole(
  actor: { identityId: string; orgId: string },
  level: "none" | "view" | "edit" | "manage",
  scope: DataScopeOption = "all",
) {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id)
     SELECT $1,'custom','company',$2,$1::uuid::text,'服务申请测试角色',$3,id FROM public.roles WHERE code='company-super-admin'`,
    [id, actor.orgId, scope],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level)
     SELECT $1,app_code,code,CASE WHEN app_code='platform' AND code='subscription' THEN $2 ELSE 'none' END FROM public.features`,
    [id, level],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    actor.identityId,
    id,
  ]);
  return id;
}

/** 未开通学校：只建组织，不写服务，用于验证 open 申请。 */
async function schoolWithoutService() {
  const id = v7();
  await f.pool.query(
    "INSERT INTO public.orgs(id,type,name,code,region_code) VALUES($1,'school','未开通申请学校',$1::uuid::text,'990101')",
    [id],
  );
  return id;
}

function requestBody(type: "open" | "renew" | "change", overrides = {}) {
  const start = today();
  return {
    type,
    contractNo: "HT-2026-001",
    serviceStart: start,
    serviceEnd: calendarDays(start, 364),
    graceDays: 30,
    apps: [],
    ...overrides,
  };
}

it("开通申请生成待办，审核通过后学校应用立即可用且写入历史", async () => {
  const schoolId = await schoolWithoutService();
  const sales = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(sales, "edit");
  const approver = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(approver, "manage");

  const before = await f.request(`/schools/${schoolId}/apps`, "GET");
  expect(before.status).toBe(200);
  expect(
    successResponseSchema(schoolAppsSchema).parse(await before.json()).data
      .accessMode,
  ).toBe("unavailable");

  const options = await f.request(
    `/subscriptions/${schoolId}/requests/options`,
    "GET",
    undefined,
    sales.token,
  );
  expect(options.status).toBe(200);
  expect(
    successResponseSchema(subscriptionRequestOptionsSchema).parse(
      await options.json(),
    ).data,
  ).toEqual({ canCreate: true, canApprove: false });

  const created = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("open", {
      salesIdentityId: sales.identityId,
      apps: [
        {
          code: "org",
          startDate: today(),
          endDate: calendarDays(today(), 364),
          source: "contract",
        },
      ],
    }),
    sales.token,
  );
  expect(created.status).toBe(201);
  const request = successResponseSchema(subscriptionRequestSchema).parse(
    await created.json(),
  ).data;
  expect(request.status).toBe("pending");
  expect(request.allowedActions).toEqual([]);
  expect(request.apps.map((app) => app.code).sort()).toEqual(["org", "school"]);

  const todo = await f.pool.query(
    "SELECT status,type,assignee_org_id,ref_id FROM public.todos WHERE ref_id=$1",
    [request.id],
  );
  expect(todo.rows[0]).toMatchObject({
    status: "pending",
    type: "subscription_review",
    assignee_org_id: f.admin.orgId,
    ref_id: request.id,
  });

  const approved = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/approve`,
    "POST",
    { version: request.version, comment: "合同已核对" },
    approver.token,
  );
  expect(approved.status).toBe(200);
  const decided = successResponseSchema(subscriptionRequestSchema).parse(
    await approved.json(),
  ).data;
  expect(decided.status).toBe("approved");
  expect(decided.decidedBy).toBe(approver.identityId);

  const apps = await f.request(
    `/schools/${schoolId}/apps`,
    "GET",
    undefined,
    f.admin.token,
  );
  expect(apps.status).toBe(200);
  expect(
    successResponseSchema(schoolAppsSchema)
      .parse(await apps.json())
      .data.apps.map((app) => app.code)
      .sort(),
  ).toEqual(["org", "school"]);

  const [subscription] = (
    await f.pool.query(
      "SELECT contract_no,status FROM public.school_subscriptions WHERE school_id=$1 AND deleted_at IS NULL",
      [schoolId],
    )
  ).rows;
  expect(subscription).toMatchObject({
    contract_no: "HT-2026-001",
    status: "active",
  });
  const logs = await f.pool.query(
    "SELECT action FROM public.school_subscription_logs WHERE school_id=$1 ORDER BY created_at",
    [schoolId],
  );
  expect(logs.rows.map((row) => row.action)).toContain("initialize");
  const todos = await f.pool.query(
    "SELECT status,handled_by FROM public.todos WHERE ref_id=$1",
    [request.id],
  );
  expect(todos.rows[0]).toMatchObject({
    status: "approved",
    handled_by: approver.identityId,
  });
  const audits = await f.pool.query(
    "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
    [request.id],
  );
  expect(audits.rows.map((row) => row.action)).toEqual(
    expect.arrayContaining([
      "subscription.request_create",
      "subscription.request_approve",
    ]),
  );
});

it("续约审核通过后服务期与基础应用同步延长", async () => {
  const profile = await f.profile();
  const schoolId = profile.id;
  const sales = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(sales, "edit");
  const approver = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(approver, "manage");

  const end = calendarDays(today(), 729);
  const created = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", {
      contractNo: "HT-2026-002",
      serviceStart: today(),
      serviceEnd: end,
      salesIdentityId: sales.identityId,
    }),
    sales.token,
  );
  expect(created.status).toBe(201);
  const request = successResponseSchema(subscriptionRequestSchema).parse(
    await created.json(),
  ).data;

  const approved = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/approve`,
    "POST",
    { version: request.version },
    approver.token,
  );
  expect(approved.status).toBe(200);

  const { rows } = await f.pool.query(
    "SELECT contract_no,(service_end AT TIME ZONE 'Asia/Shanghai')::date::text AS service_end FROM public.school_subscriptions WHERE school_id=$1",
    [schoolId],
  );
  expect(rows[0]).toMatchObject({
    contract_no: "HT-2026-002",
    service_end: end,
  });
  const baseApps = await f.pool.query(
    "SELECT (end_date AT TIME ZONE 'Asia/Shanghai')::date::text AS end_date FROM public.school_apps WHERE school_id=$1 AND app_code='school' AND deleted_at IS NULL",
    [schoolId],
  );
  expect(baseApps.rows[0]?.end_date).toBe(end);
  const logs = await f.pool.query(
    "SELECT action FROM public.school_subscription_logs WHERE school_id=$1 ORDER BY created_at",
    [schoolId],
  );
  expect(logs.rows.map((row) => row.action)).toContain("request_approved");
});

it("同一学校只能有一条待审申请，且不能审核自己提交的申请", async () => {
  const profile = await f.profile();
  const schoolId = profile.id;
  const admin = await f.seed("company", "company-super-admin", f.admin.orgId);

  const first = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", { contractNo: "HT-2026-003" }),
    admin.token,
  );
  expect(first.status).toBe(201);
  const request = successResponseSchema(subscriptionRequestSchema).parse(
    await first.json(),
  ).data;

  const duplicate = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", { contractNo: "HT-2026-004" }),
    admin.token,
  );
  await denied(duplicate, 409, 90002);

  const self = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/approve`,
    "POST",
    { version: request.version },
    admin.token,
  );
  await denied(self, 403, 13004);

  const approver = await f.seed(
    "company",
    "company-super-admin",
    f.admin.orgId,
  );
  const rejected = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/reject`,
    "POST",
    { version: request.version, comment: "合同信息不一致" },
    approver.token,
  );
  expect(rejected.status).toBe(200);
  expect(
    successResponseSchema(subscriptionRequestSchema).parse(
      await rejected.json(),
    ).data.status,
  ).toBe("rejected");
});

it("没有提交或审核权限时拒绝，且跨校与不适用应用被拦截", async () => {
  const profile = await f.profile();
  const schoolId = profile.id;
  const viewer = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(viewer, "view");
  const sales = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(sales, "edit");
  const approver = await f.seed("company", null, f.admin.orgId);
  await subscriptionRole(approver, "manage");

  const noCreate = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", { contractNo: "HT-2026-005" }),
    viewer.token,
  );
  await denied(noCreate, 403, 11101);

  const notApplicable = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", {
      contractNo: "HT-2026-006",
      apps: [
        {
          code: "platform",
          startDate: today(),
          endDate: calendarDays(today(), 364),
          source: "contract",
        },
      ],
    }),
    sales.token,
  );
  await denied(notApplicable, 400, 90001);

  const created = await f.request(
    `/subscriptions/${schoolId}/requests`,
    "POST",
    requestBody("renew", { contractNo: "HT-2026-007" }),
    sales.token,
  );
  expect(created.status).toBe(201);
  const request = successResponseSchema(subscriptionRequestSchema).parse(
    await created.json(),
  ).data;

  const other = await f.profile();
  const crossSchool = await f.request(
    `/subscriptions/${other.id}/requests/${request.id}/approve`,
    "POST",
    { version: request.version },
    approver.token,
  );
  await denied(crossSchool, 404, 90004);

  const noApprove = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/approve`,
    "POST",
    { version: request.version },
    sales.token,
  );
  await denied(noApprove, 403, 11101);

  const list = await f.request(
    `/subscriptions/${schoolId}/requests?status=pending`,
    "GET",
    undefined,
    approver.token,
  );
  expect(list.status).toBe(200);
  const page = successResponseSchema(subscriptionRequestsSchema).parse(
    await list.json(),
  ).data;
  expect(page.items.map((item) => item.id)).toContain(request.id);
  expect(page.items[0]?.allowedActions).toEqual(["approve", "reject"]);

  const stale = await f.request(
    `/subscriptions/${schoolId}/requests/${request.id}/approve`,
    "POST",
    { version: request.version + 9 },
    approver.token,
  );
  await denied(stale, 409, 90002);
});
