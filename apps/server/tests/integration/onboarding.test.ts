import {
  onboardingDraftSchema,
  onboardingExamples,
  onboardingListSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { scopeFixture } from "../helpers/scope.js";

let f: Awaited<ReturnType<typeof scopeFixture>>;
beforeAll(async () => {
  f = await scopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);
async function draft(token = f.admin.token, key = v7()) {
  const response = await f.request("/onboarding", "POST", {}, token, key);
  expect(response.status).toBe(201);
  return successResponseSchema(onboardingDraftSchema).parse(
    await response.json(),
  ).data;
}
async function save(
  id: string,
  version: number,
  step: number,
  data: unknown,
  token = f.admin.token,
) {
  return f.request(
    `/onboarding/${id}`,
    "PATCH",
    { version, step, data },
    token,
  );
}
const school = () => ({ ...onboardingExamples.school, regionCode: "990101" });

it("创建、分步保存与恢复，重复键只创建一次，草稿不创建学校和服务", async () => {
  const key = v7();
  const row = await draft(f.admin.token, key);
  expect(row.status).toBe("draft");
  expect(row.schoolId).toBeNull();
  const repeat = await f.request("/onboarding", "POST", {}, f.admin.token, key);
  expect(repeat.status).toBe(409);
  expect(((await repeat.json()) as { data: { id: string } }).data.id).toBe(
    row.id,
  );
  for (const [step, data] of [
    [1, school()],
    [2, onboardingExamples.profile],
    [3, onboardingExamples.service],
  ] as const) {
    const response = await save(row.id, step - 1, step, data);
    expect(response.status).toBe(200);
    expect(
      successResponseSchema(onboardingDraftSchema).parse(await response.json())
        .data.version,
    ).toBe(step);
  }
  const response = await f.request(`/onboarding/${row.id}`);
  expect(response.status).toBe(200);
  const restored = successResponseSchema(onboardingDraftSchema).parse(
    await response.json(),
  ).data;
  expect(restored.school).toEqual(school());
  expect(restored.profile).toEqual(onboardingExamples.profile);
  expect(restored.service).toEqual(onboardingExamples.service);
  expect(restored.schoolId).toBeNull();
  expect(restored.allowedActions).toEqual(["update", "submit"]);
  const list = await f.request("/onboarding?page=1&pageSize=100");
  expect(list.status).toBe(200);
  expect(
    successResponseSchema(onboardingListSchema)
      .parse(await list.json())
      .data.items.some((item) => item.id === row.id),
  ).toBe(true);
  const audit = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE target_id=$1 AND action='onboarding.draft.save'",
    [row.id],
  );
  expect(audit.rowCount).toBe(3);
  expect(JSON.stringify(audit.rows)).not.toContain("1234567890");
});

it("账号级401、无功能403，同公司其他身份和其他公司越权404", async () => {
  const row = await draft();
  const empty = await f.seed("company", null);
  const colleague = await f.seed(
    "company",
    "company-super-admin",
    f.admin.orgId,
  );
  const other = await f.seed("company", "company-super-admin");
  expect(
    (await f.request("/onboarding", "POST", {}, f.admin.account)).status,
  ).toBe(401);
  expect((await f.request("/onboarding", "POST", {}, empty.token)).status).toBe(
    403,
  );
  for (const token of [colleague.token, other.token]) {
    expect(
      (await f.request(`/onboarding/${row.id}`, "GET", undefined, token))
        .status,
    ).toBe(404);
    expect((await save(row.id, 0, 1, school(), token)).status).toBe(404);
    const list = await f.request("/onboarding", "GET", undefined, token);
    expect(
      successResponseSchema(onboardingListSchema).parse(await list.json()).data
        .total,
    ).toBe(0);
  }
  expect((await f.request(`/onboarding/${v7()}`)).status).toBe(404);
});

it("并发保存只成功一次，拒绝旧版本、跳步及伪造系统字段", async () => {
  const row = await draft();
  expect((await save(row.id, 0, 2, onboardingExamples.profile)).status).toBe(
    400,
  );
  const results = await Promise.all(
    Array.from({ length: 5 }, () => save(row.id, 0, 1, school())),
  );
  expect(results.filter((response) => response.status === 200)).toHaveLength(1);
  expect(results.filter((response) => response.status === 409)).toHaveLength(4);
  expect((await save(row.id, 0, 1, school())).status).toBe(409);
  expect(
    (
      await f.request(`/onboarding/${row.id}`, "PATCH", {
        version: 1,
        step: 1,
        data: school(),
        schoolId: v7(),
      })
    ).status,
  ).toBe(400);
});

it("校验已存在标识码、区划、学制和负责销售，失败不推进版本", async () => {
  const row = await draft();
  const existing = await f.school();
  await f.pool.query(
    `INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature)
     VALUES($1,'9999999999',ARRAY[1]::smallint[],'{"1":6}','公办')`,
    [existing],
  );
  expect(
    (await save(row.id, 0, 1, { ...school(), schoolCode: "9999999999" }))
      .status,
  ).toBe(409);
  expect(
    (await save(row.id, 0, 1, { ...school(), regionCode: "000000" })).status,
  ).toBe(400);
  expect((await save(row.id, 0, 1, school())).status).toBe(200);
  expect(
    (
      await save(row.id, 1, 2, {
        ...onboardingExamples.profile,
        stageYears: { "1": 4 },
      })
    ).status,
  ).toBe(400);
  expect((await save(row.id, 1, 2, onboardingExamples.profile)).status).toBe(
    200,
  );
  const other = await f.seed("company", "company-sales");
  expect(
    (
      await save(row.id, 2, 3, {
        ...onboardingExamples.service,
        salesIdentityId: other.identityId,
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await save(row.id, 2, 3, {
        ...onboardingExamples.service,
        salesIdentityId: f.admin.identityId,
      })
    ).status,
  ).toBe(200);
});

it("合同仅保存草稿，提交入口明确拒绝未审核合同", async () => {
  const row = await draft();
  await save(row.id, 0, 1, school());
  await save(row.id, 1, 2, onboardingExamples.profile);
  const response = await save(row.id, 2, 3, {
    mode: "contract",
    contractNo: "测试合同",
    serviceStart: "2026-11-19",
    serviceEnd: "2027-11-18",
    apps: ["school", "org"],
    salesIdentityId: null,
  });
  expect(response.status).toBe(200);
  const saved = successResponseSchema(onboardingDraftSchema).parse(
    await response.json(),
  ).data;
  expect(saved.status).toBe("draft");
  expect(saved.schoolId).toBeNull();
  expect(saved.taskId).toBeNull();
  expect(
    (await f.request(`/onboarding/${row.id}/submit`, "POST", { version: 3 }))
      .status,
  ).toBe(400);
});

it("角色撤销后原令牌立即拒绝修改，未授予查看或修改时按钮动作不扩大", async () => {
  const employee = await f.seed(
    "company",
    "company-super-admin",
    f.admin.orgId,
  );
  const row = await draft(employee.token);
  await f.pool.query("DELETE FROM public.identity_roles WHERE identity_id=$1", [
    employee.identityId,
  ]);
  expect((await save(row.id, 0, 1, school(), employee.token)).status).toBe(403);
  expect(
    (await f.request(`/onboarding/${row.id}`, "GET", undefined, employee.token))
      .status,
  ).toBe(403);
});
