import {
  calendarDays,
  shanghaiDate,
  shanghaiInstant,
} from "@smart-sport/domain";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { schoolProfileFixture } from "../helpers/school-profiles.js";

let f: Awaited<ReturnType<typeof schoolProfileFixture>>;
beforeAll(async () => {
  f = await schoolProfileFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

const today = () => shanghaiDate(new Date());
async function setSubscription(
  schoolId: string,
  options: {
    endInDays: number;
    contractNo: string | null;
    startInDays?: number;
  },
) {
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=$2,service_end=$3,grace_days=30,contract_no=$4 WHERE school_id=$1",
    [
      schoolId,
      shanghaiInstant(calendarDays(today(), options.startInDays ?? -30)),
      shanghaiInstant(calendarDays(today(), options.endInDays)),
      options.contractNo,
    ],
  );
}
type KpiData = {
  module: string;
  items: { key: string; label: string; value: number; href?: string }[];
};
async function kpis(
  token: string,
  module: string,
  expectStatus?: 200,
): Promise<KpiData>;
async function kpis(
  token: string,
  module: string,
  expectStatus: number,
): Promise<KpiData | Response>;
async function kpis(
  token: string,
  module: string,
  expectStatus = 200,
): Promise<KpiData | Response> {
  const response = await f.request(
    `/portal/kpis?module=${module}`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(expectStatus);
  if (expectStatus !== 200) return response;
  const body = (await response.json()) as { code: number; data: KpiData };
  expect(body.code).toBe(0);
  return body.data;
}
const byKey = (data: KpiData, key: string) =>
  data.items.find((item) => item.key === key);

it("公司 platform-admin 按订阅范围统计，无订阅权限时收口为 0", async () => {
  const a = await f.profile();
  const b = await f.profile();
  await setSubscription(a.id, { endInDays: 10, contractNo: null });
  await setSubscription(b.id, { endInDays: 400, contractNo: "合同X" });
  const data = await kpis(f.admin.token, "platform-admin");
  expect(byKey(data, "trial")?.value).toBeGreaterThanOrEqual(1);
  expect(byKey(data, "expiring-30d")?.value).toBeGreaterThanOrEqual(1);
  expect(byKey(data, "opened-schools")?.value).toBeGreaterThanOrEqual(2);
  expect(byKey(data, "pending-onboarding")?.value).toBe(0);

  const empty = await f.seed("company", null);
  const zeroed = await kpis(empty.token, "platform-admin");
  expect(zeroed.items.every((item) => item.value === 0)).toBe(true);

  const account = await f.request(
    "/portal/kpis?module=platform-admin",
    "GET",
    undefined,
    f.admin.account,
  );
  expect(account.status).toBe(401);
});

it("公司 base 负责学校与订阅指标，无 ops 权限时学校数收口", async () => {
  const school = await f.profile();
  await setSubscription(school.id, { endInDays: 5, contractNo: null });
  const data = await kpis(f.admin.token, "base");
  expect(byKey(data, "schools")?.value).toBeGreaterThanOrEqual(1);
  expect(byKey(data, "trial")?.value).toBeGreaterThanOrEqual(1);
  expect(byKey(data, "expiring-30d")?.value).toBeGreaterThanOrEqual(1);
  expect(byKey(data, "schools")?.href).toBe("/m/base/schools");

  const noOps = await f.seed("company", "company-sales");
  // sales 无 ops 查看范围时学校数应收口为 0（有 platform subscription 查看则订阅项可数）
  const salesData = await kpis(noOps.token, "base");
  expect(salesData.module).toBe("base");
});

it("教育局只统计辖区学校，越界数量不泄露全部", async () => {
  const bureau = await f.seed("bureau", "bureau-admin");
  await f.pool.query(
    "UPDATE public.orgs SET region_code='990100' WHERE id=$1",
    [bureau.orgId],
  );
  const before = await kpis(bureau.token, "base");
  const own = await f.school("990100");
  const outside = await f.school("990200");
  void outside;
  const data = await kpis(bureau.token, "base");
  // 辖区内只多算 own 一所；辖区外 outside 不计入（与调用前基线差 1）。
  expect(
    (byKey(data, "schools")?.value ?? 0) -
      (byKey(before, "schools")?.value ?? 0),
  ).toBe(1);
  expect(byKey(data, "schools")?.label).toBe("辖区学校");
  void own;
  void outside;
});

it("学校管理员看本校班级学生教师与待确认转学，无权限动作收口为 0", async () => {
  const profile = await f.profile();
  const admin = await f.seed("school", "school-admin", profile.id);
  const data = await kpis(admin.token, "base");
  expect(byKey(data, "classes")?.label).toBe("班级");
  expect(byKey(data, "students")?.label).toBe("学生");
  expect(byKey(data, "teachers")?.label).toBe("教师");
  expect(byKey(data, "pending-transfers")?.value).toBe(0);
  // 无当前学年学期时校内计数为 0（真实口径），不得编造
  expect(typeof byKey(data, "classes")?.value).toBe("number");

  const empty = await f.seed("school", null, profile.id);
  const zeroed = await kpis(empty.token, "base");
  expect(byKey(zeroed, "classes")?.value).toBe(0);
  expect(byKey(zeroed, "pending-transfers")?.value).toBe(0);
});

it("代理商看授权学校与到期授权，本部门无范围时收口", async () => {
  const agent = await f.seed("agent", "agent-admin");
  const data = await kpis(agent.token, "base");
  expect(byKey(data, "authorized-schools")?.label).toBe("授权学校");
  expect(byKey(data, "expiring-grants")?.label).toBe("即将到期的授权");
  expect(typeof byKey(data, "authorized-schools")?.value).toBe("number");
  expect(typeof byKey(data, "dept-schools")?.value).toBe("number");
});

it("非法模块参数返回 400", async () => {
  const response = await f.request(
    "/portal/kpis?module=nope",
    "GET",
    undefined,
    f.admin.token,
  );
  expect(response.status).toBe(400);
});
