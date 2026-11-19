import { randomBytes } from "node:crypto";
import {
  loginResponseSchema,
  type OnboardingAdministrator,
  type OnboardingDraft,
  onboardingAdministratorResultSchema,
  selectIdentityResponseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { PasswordHasher } from "../../src/infra/crypto/password-hasher.js";
import { onboardingFixture } from "../helpers/onboarding.js";

let f: Awaited<ReturnType<typeof onboardingFixture>>;
beforeAll(async () => {
  f = await onboardingFixture(true);
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);
const administrator = () => ({
  realName: "学校管理员验收",
  account: `school-${v7()}`,
});
async function ready() {
  const row = await f.submit(await f.prepared());
  await f.execution.execute(await f.reference(row.id));
  return f.detail(row.id);
}
function request(
  row: OnboardingDraft,
  data = administrator(),
  token = f.admin.token,
  key = v7(),
) {
  return f.request(
    `/onboarding/${row.id}/administrator`,
    "POST",
    { version: row.version, data },
    token,
    key,
  );
}
async function create(
  row: OnboardingDraft,
  data = administrator(),
  key = v7(),
) {
  const response = await request(row, data, f.admin.token, key);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return successResponseSchema(onboardingAdministratorResultSchema).parse(
    await response.json(),
  ).data;
}
async function failure(response: Response, status: number, code: number) {
  expect(response.status).toBe(status);
  expect(((await response.json()) as { code: number }).code).toBe(code);
}

it("创建首管与推进第⑥步同事务，凭据只在创建结果返回，同键重放不重复", async () => {
  const row = await ready(),
    data = administrator(),
    key = v7();
  const result = await create(row, data, key);
  expect(result).toMatchObject({
    accountCreated: true,
    username: data.account,
    initialPassword: "123456",
    draft: { status: "import", step: 6, version: row.version + 1 },
  });
  const stored = await f.pool.query(
    "SELECT u.*,i.id AS identity_id FROM public.users u JOIN public.identities i ON i.user_id=u.id WHERE i.id=$1",
    [result.draft.administratorIdentityId],
  );
  expect(stored.rows[0]).toMatchObject({
    must_change_password: true,
    status: 1,
    real_name: data.realName,
  });
  expect(
    await new PasswordHasher().verify(
      stored.rows[0].password_hash,
      result.initialPassword ?? "",
    ),
  ).toBe(true);
  expect(
    (
      await f.pool.query(
        "SELECT r.code FROM public.identity_roles ir JOIN public.roles r ON r.id=ir.role_id WHERE ir.identity_id=$1",
        [result.draft.administratorIdentityId],
      )
    ).rows,
  ).toEqual([{ code: "school-admin" }]);
  const repeat = await request(row, data, f.admin.token, key);
  expect(repeat.status).toBe(409);
  expect(((await repeat.json()) as { data: unknown }).data).toEqual(result);
  await failure(await request(row, data), 409, 90002);
  const draft = await f.detail(row.id);
  expect(JSON.stringify(draft)).not.toMatch(
    /password|initialPassword|学校管理员验收/i,
  );
  const audit = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE target_id=ANY($1::uuid[])",
    [[row.id, result.draft.administratorIdentityId]],
  );
  expect(JSON.stringify(audit.rows)).not.toMatch(
    /123456|password|学校管理员验收/i,
  );
  expect(
    (
      await f.pool.query("SELECT id FROM public.identities WHERE org_id=$1", [
        row.schoolId,
      ])
    ).rowCount,
  ).toBe(1);
});

it("真实登录必须先改密，改密后可选择学校并访问基础信息模块和成员接口", async () => {
  const row = await ready(),
    result = await create(row);
  const login = await f.request("/auth/login", "POST", {
    account: result.username,
    password: result.initialPassword,
  });
  expect(login.status).toBe(200);
  const account = successResponseSchema(loginResponseSchema).parse(
    await login.json(),
  ).data;
  expect(account.mustChangePassword).toBe(true);
  await failure(
    await f.request(
      "/auth/select-identity",
      "POST",
      { identityId: result.draft.administratorIdentityId },
      account.accessToken,
    ),
    403,
    11101,
  );
  const password = `School${randomBytes(8).toString("hex")}!`;
  const change = await fetch(`${f.base}/api/v1/auth/change-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${account.accessToken}`,
      Cookie: login.headers.get("set-cookie")?.split(";")[0] ?? "",
    },
    body: JSON.stringify({
      oldPassword: result.initialPassword,
      newPassword: password,
    }),
  });
  expect(change.status).toBe(200);
  const nextLogin = await f.request("/auth/login", "POST", {
    account: result.username,
    password,
  });
  expect(nextLogin.status).toBe(200);
  const fresh = successResponseSchema(loginResponseSchema).parse(
    await nextLogin.json(),
  ).data;
  expect(fresh.mustChangePassword).toBe(false);
  const select = await f.request(
    "/auth/select-identity",
    "POST",
    { identityId: result.draft.administratorIdentityId },
    fresh.accessToken,
  );
  expect(select.status).toBe(201);
  const school = successResponseSchema(selectIdentityResponseSchema).parse(
    await select.json(),
  ).data;
  expect(school.identity.orgId).toBe(row.schoolId);
  for (const path of [
    "/modules/available",
    "/menus/current?module=base",
    "/members",
  ]) {
    const response = await f.request(
      path,
      "GET",
      undefined,
      school.accessToken,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    if (path.includes("modules"))
      expect(JSON.stringify(body)).toContain("基础信息");
    if (path.includes("menus"))
      expect(JSON.stringify(body)).toContain("学生管理");
  }
});

it("已有账号追加身份不改变共享资料和密码，同一账号可成为两校首管", async () => {
  const existing = await f.seed("school", "school-admin");
  const before = (
    await f.pool.query("SELECT * FROM public.users WHERE id=$1", [
      existing.userId,
    ])
  ).rows[0];
  const row = await ready();
  const result = await create(row, {
    realName: "不覆盖姓名",
    account: before.username,
  });
  expect(result).toMatchObject({
    accountCreated: false,
    initialPassword: null,
    username: before.username,
  });
  expect(
    (
      await f.pool.query("SELECT * FROM public.users WHERE id=$1", [
        existing.userId,
      ])
    ).rows[0],
  ).toEqual(before);
  expect(
    (
      await f.pool.query(
        "SELECT user_id,org_id,type FROM public.identities WHERE id=$1",
        [result.draft.administratorIdentityId],
      )
    ).rows[0],
  ).toEqual({ user_id: existing.userId, org_id: row.schoolId, type: "school" });
  expect(
    (
      await f.pool.query(
        "SELECT role_id FROM public.identity_roles WHERE identity_id=$1",
        [existing.identityId],
      )
    ).rowCount,
  ).toBe(1);
});

it("手机号建号只保存密文和哈希，可用手机号登录；邮箱冲突不会合并不同账号", async () => {
  const phone = "13800005678",
    row = await ready();
  const data: OnboardingAdministrator["data"] = {
    realName: "手机号管理员",
    account: phone,
    email: "onboarding-phone@example.test",
  };
  const response = await request(row, data);
  expect(response.status).toBe(200);
  const result = successResponseSchema(
    onboardingAdministratorResultSchema,
  ).parse(await response.json()).data;
  const stored = (
    await f.pool.query("SELECT * FROM public.users WHERE username=$1", [
      result.username,
    ])
  ).rows[0];
  expect(stored.username).not.toBe(phone);
  expect(stored.phone).not.toContain(phone);
  expect(stored.phone_hash).toBe(
    new MemberCredentials(f.config).phoneHash(phone),
  );
  const login = await f.request("/auth/login", "POST", {
    account: phone,
    password: result.initialPassword,
  });
  expect(login.status).toBe(200);
  const second = await ready();
  expect(
    (await create(second, { realName: "原资料不变", account: phone }))
      .accountCreated,
  ).toBe(false);
  const other = await f.seed("company", null),
    third = await ready();
  await failure(
    await request(third, { ...data, account: other.userId }),
    409,
    12008,
  );
  expect((await f.detail(third.id)).status).toBe("administrator");
});

it("拒绝无权限、账号令牌和他人草稿，幂等重放前仍核对归属与停用状态", async () => {
  const row = await ready(),
    other = await f.seed("company", "company-super-admin", f.admin.orgId),
    empty = await f.seed("company", null);
  await failure(
    await request(row, administrator(), f.admin.account),
    401,
    10005,
  );
  await failure(await request(row, administrator(), empty.token), 403, 11101);
  await failure(await request(row, administrator(), other.token), 404, 90004);
  const data = administrator(),
    key = v7();
  await create(row, data, key);
  await f.pool.query("UPDATE public.orgs SET status=0 WHERE id=$1", [
    row.schoolId,
  ]);
  await failure(await request(row, data, f.admin.token, key), 404, 90004);
});

it("未建库、版本过期、停用账号及不可用学校库不创建身份", async () => {
  const queued = await f.submit(await f.prepared());
  await failure(await request(queued), 400, 90001);
  await f.execution.execute(await f.reference(queued.id));
  const row = await f.detail(queued.id);
  await failure(
    await request({ ...row, version: row.version - 1 }),
    409,
    90002,
  );
  const existing = await f.seed("company", null);
  await f.pool.query("UPDATE public.users SET status=0 WHERE id=$1", [
    existing.userId,
  ]);
  await failure(
    await request(row, { realName: "停用账号", account: existing.userId }),
    404,
    90004,
  );
  await f.pool.query(
    "UPDATE public.school_tenants SET status='failed' WHERE school_id=$1",
    [row.schoolId],
  );
  await failure(await request(row), 404, 90004);
  expect(
    (
      await f.pool.query("SELECT id FROM public.identities WHERE org_id=$1", [
        row.schoolId,
      ])
    ).rowCount,
  ).toBe(0);
});

it("管理员模板缺少完整管理能力时阻止创建，学校过期或停用也不能继续", async () => {
  const row = await ready();
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=(SELECT id FROM public.roles WHERE code='school-admin') AND app_code='org' AND feature_code='role'",
  );
  try {
    await failure(await request(row), 400, 90001);
  } finally {
    await f.pool.query(
      "UPDATE public.role_grants SET level='manage' WHERE role_id=(SELECT id FROM public.roles WHERE code='school-admin') AND app_code='org' AND feature_code='role'",
    );
  }
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=now()-interval '1 year',service_end=now()-interval '3 months' WHERE school_id=$1",
    [row.schoolId],
  );
  expect((await request(row)).status).toBe(403);
  expect((await f.detail(row.id)).administratorIdentityId).toBeNull();
});

it("账号、身份、角色或审计失败全部回滚；并发创建只有一次成功", async () => {
  const row = await ready(),
    data = administrator();
  await f.pool.query(`CREATE FUNCTION public.reject_admin_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='onboarding.administrator.create' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_admin_audit BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.reject_admin_audit()`);
  try {
    expect((await request(row, data)).status).toBe(500);
  } finally {
    await f.pool.query(
      "DROP TRIGGER reject_admin_audit ON public.audit_logs; DROP FUNCTION public.reject_admin_audit()",
    );
  }
  expect(
    (
      await f.pool.query("SELECT id FROM public.users WHERE username=$1", [
        data.account,
      ])
    ).rowCount,
  ).toBe(0);
  expect((await f.detail(row.id)).version).toBe(row.version);
  expect(
    (
      await f.pool.query("SELECT id FROM public.identities WHERE org_id=$1", [
        row.schoolId,
      ])
    ).rowCount,
  ).toBe(0);
  const responses = await Promise.all([request(row, data), request(row, data)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    (
      await f.pool.query("SELECT id FROM public.identities WHERE org_id=$1", [
        row.schoolId,
      ])
    ).rowCount,
  ).toBe(1);
});

it("开通功能不能越过分配角色上限，角色模板调整后按真实权限拦截", async () => {
  const row = await ready(),
    limited = await f.seed("company", null, f.admin.orgId);
  const roleId = await f.role(limited.identityId, limited.orgId, "all", "none");
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='platform' AND feature_code='onboarding'",
    [roleId],
  );
  await f.pool.query(
    "UPDATE public.onboarding_drafts SET created_by=$2 WHERE id=$1",
    [row.id, limited.identityId],
  );
  await failure(await request(row, administrator(), limited.token), 403, 11102);
  expect(
    (
      await f.pool.query("SELECT id FROM public.identities WHERE org_id=$1", [
        row.schoolId,
      ])
    ).rowCount,
  ).toBe(0);
});

it("已有学校身份不被覆盖，已有首管时不能通过向导再建管理员", async () => {
  const row = await ready();
  const member = await f.seed("school", null, row.schoolId ?? undefined);
  await failure(
    await request(row, { realName: "不能覆盖", account: member.userId }),
    409,
    12009,
  );
  expect(
    (
      await f.pool.query(
        "SELECT role_id FROM public.identity_roles WHERE identity_id=$1",
        [member.identityId],
      )
    ).rowCount,
  ).toBe(0);
  const existing = await f.seed(
    "school",
    "school-admin",
    row.schoolId ?? undefined,
  );
  const data = administrator();
  await failure(await request(row, data), 400, 90001);
  expect(
    (
      await f.pool.query("SELECT id FROM public.users WHERE username=$1", [
        data.account,
      ])
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await f.pool.query(
        "SELECT role_id FROM public.identity_roles WHERE identity_id=$1",
        [existing.identityId],
      )
    ).rowCount,
  ).toBe(1);
  expect((await f.detail(row.id)).status).toBe("administrator");
});

it("宽限期只读和基础应用未开通时不能创建首管，幂等重放也不能越过撤权", async () => {
  const row = await ready();
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=now()-interval '1 year',service_end=now()-interval '1 day',grace_days=30 WHERE school_id=$1",
    [row.schoolId],
  );
  await failure(await request(row), 403, 13002);
  const second = await ready();
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now() WHERE school_id=$1 AND app_code='org'",
    [second.schoolId],
  );
  await failure(await request(second), 403, 13001);
  const third = await ready(),
    data = administrator(),
    key = v7();
  await create(third, data, key);
  const bindings = await f.pool.query(
    "DELETE FROM public.identity_roles WHERE identity_id=$1 RETURNING role_id",
    [f.admin.identityId],
  );
  try {
    await failure(await request(third, data, f.admin.token, key), 403, 11101);
  } finally {
    for (const row of bindings.rows)
      await f.pool.query(
        "INSERT INTO public.identity_roles(identity_id,role_id) VALUES($1,$2)",
        [f.admin.identityId, row.role_id],
      );
  }
});
