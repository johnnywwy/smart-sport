import {
  type OnboardingDraft,
  onboardingAdministratorResultSchema,
  onboardingDraftSchema,
  onboardingExamples,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { onboardingFixture } from "../helpers/onboarding.js";

let f: Awaited<ReturnType<typeof onboardingFixture>>;
beforeAll(async () => {
  f = await onboardingFixture(true);
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

/** 走完第④⑤步，把草稿推进到第⑥步 import。 */
async function atImport(salesIdentityId: string | null = null) {
  const prepared = await f.prepared();
  let row = prepared;
  if (salesIdentityId) {
    const response = await f.request(`/onboarding/${prepared.id}`, "PATCH", {
      version: prepared.version,
      step: 3,
      data: { ...onboardingExamples.service, salesIdentityId },
    });
    expect(response.status).toBe(200);
    row = await f.detail(prepared.id);
  }
  const queued = await f.submit(row);
  await f.execution.execute(await f.reference(queued.id));
  const ready = await f.detail(queued.id);
  const administrator = await f.request(
    `/onboarding/${queued.id}/administrator`,
    "POST",
    {
      version: ready.version,
      data: { realName: "完成测试管理员", account: `admin-${v7()}` },
    },
  );
  expect(administrator.status).toBe(200);
  return successResponseSchema(onboardingAdministratorResultSchema).parse(
    await administrator.json(),
  ).data.draft;
}
function complete(row: OnboardingDraft, token = f.admin.token, key = v7()) {
  return f.request(
    `/onboarding/${row.id}/complete`,
    "POST",
    { version: row.version },
    token,
    key,
  );
}
async function failure(response: Response, status: number, code: number) {
  expect(response.status).toBe(status);
  expect(((await response.json()) as { code: number }).code).toBe(code);
}

it("完成向导写完成记录、审计与完成事件，同键重放不重复", async () => {
  const row = await atImport();
  const key = v7();
  const response = await complete(row, f.admin.token, key);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const saved = successResponseSchema(onboardingDraftSchema).parse(
    await response.json(),
  ).data;
  expect(saved).toMatchObject({
    status: "completed",
    step: 6,
    version: row.version + 1,
  });
  const audit = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE target_id=$1 AND action='onboarding.completed'",
    [row.id],
  );
  expect(audit.rowCount).toBe(1);
  expect(audit.rows[0]?.changes).toMatchObject({
    status: ["import", "completed"],
  });
  const event = await f.pool.query(
    "SELECT school_id FROM public.outbox_events WHERE topic='onboarding.completed' AND payload->>'recordId'=$1",
    [row.id],
  );
  expect(event.rowCount).toBe(1);
  expect(event.rows[0]?.school_id).toBe(row.schoolId);

  const repeat = await complete(row, f.admin.token, key);
  expect(repeat.status).toBe(409);
  expect(((await repeat.json()) as { data: unknown }).data).toEqual(saved);
  await failure(await complete(row), 409, 90002);
});

it("拒绝未到第⑥步、越权身份、账号令牌与旧版本", async () => {
  const fresh = await f.prepared();
  await failure(await complete(fresh), 400, 90001);

  const empty = await f.seed("company", null);
  const other = await f.seed("company", "company-super-admin");
  const row = await atImport();
  await failure(await complete(row, empty.token), 403, 11101);
  await failure(await complete(row, other.token), 404, 90004);
  await failure(
    await complete({ ...row, version: row.version + 5 }, f.admin.token, v7()),
    409,
    90002,
  );
  expect(
    (
      await f.request(
        `/onboarding/${row.id}/complete`,
        "POST",
        { version: row.version },
        f.admin.account,
      )
    ).status,
  ).toBe(401);
});

it("完成时给负责销售写站内消息", async () => {
  const sales = await f.seed("company", "company-sales", f.admin.orgId);
  const row = await atImport(sales.identityId);
  expect((await complete(row)).status).toBe(200);
  const notices = await f.pool.query(
    "SELECT title, category FROM public.notifications WHERE identity_id=$1",
    [sales.identityId],
  );
  expect(notices.rowCount).toBe(1);
  expect(notices.rows[0]?.category).toBe("system");
});
