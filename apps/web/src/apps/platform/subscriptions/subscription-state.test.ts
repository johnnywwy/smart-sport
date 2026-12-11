import { expect, it } from "vitest";
import {
  dateInputValue,
  initialSubscriptionQuery,
  subscriptionQueryString,
  subscriptionRequestFormSchema,
} from "./subscription-state";

it("服务列表查询串只带真实筛选条件", () => {
  expect(subscriptionQueryString(initialSubscriptionQuery)).toBe(
    "page=1&pageSize=20",
  );
  expect(
    subscriptionQueryString({
      ...initialSubscriptionQuery,
      page: 3,
      keyword: "实验小学",
      filters: { status: "grace", expiringInDays: "30" },
    }),
  ).toBe(
    "page=3&pageSize=20&keyword=%E5%AE%9E%E9%AA%8C%E5%B0%8F%E5%AD%A6&status=grace&expiringInDays=30",
  );
});

it("申请表单按合同编号决定试用或合同来源，并自动带上基础应用", () => {
  const salesIdentityId = "019a9a40-0000-7000-8000-000000000001";
  const schema = subscriptionRequestFormSchema(salesIdentityId);
  const base = {
    type: "renew",
    serviceStart: "2026-12-01",
    serviceEnd: "2027-11-30",
    graceDays: 30,
  };
  expect(
    schema.safeParse({ ...base, contractNo: "" }).success,
    "续约必须填写合同编号",
  ).toBe(false);
  const parsed = schema.safeParse({ ...base, contractNo: "HT-1" });
  expect(parsed.success).toBe(true);
  if (!parsed.success) return;
  expect(parsed.data.salesIdentityId).toBe(salesIdentityId);
  expect(parsed.data.apps.map((app) => app.code).sort()).toEqual([
    "org",
    "school",
  ]);
  expect(parsed.data.apps.every((app) => app.source === "contract")).toBe(true);
  const trial = schema.safeParse({ ...base, contractNo: "", type: "open" });
  expect(trial.success).toBe(true);
  if (trial.success)
    expect(trial.data.apps.every((app) => app.source === "trial")).toBe(true);
});

it("日期输入保持 YYYY-MM-DD，不会输出本地化格式", () => {
  expect(dateInputValue("2026-12-03")).toBe("2026-12-03");
  expect(dateInputValue("2026-12-03T00:00:00.000Z")).toBe("2026-12-03");
  expect(dateInputValue(null)).toBe("");
});
