import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { onboardingFixture } from "../helpers/onboarding.js";

let f: Awaited<ReturnType<typeof onboardingFixture>>;
beforeAll(async () => {
  f = await onboardingFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

it("试用提交原子创建学校、档案、服务、任务与引用事件，同键重放不会重复创建", async () => {
  const row = await f.prepared(),
    key = v7();
  const submitted = await f.submit(row, false, key);
  expect(submitted.status).toBe("queued");
  expect(submitted.step).toBe(4);
  expect(submitted.progress).toBe(0);
  expect(submitted.schoolId).not.toBeNull();
  expect(submitted.taskId).not.toBeNull();
  expect(await f.schemaExists(submitted.schoolId)).toBe(false);
  const { rows } = await f.pool.query(
    `SELECT (SELECT count(*)::int FROM public.school_profiles WHERE school_id=$1) AS profiles,
     (SELECT count(*)::int FROM public.school_subscriptions WHERE school_id=$1 AND contract_no IS NULL) AS services,
     (SELECT count(*)::int FROM public.school_apps WHERE school_id=$1) AS apps,
     (SELECT count(*)::int FROM public.tasks WHERE school_id=$1) AS tasks`,
    [submitted.schoolId],
  );
  expect(rows[0]).toEqual({ profiles: 1, services: 1, apps: 2, tasks: 1 });
  const event = await f.pool.query(
    "SELECT payload,created_by,school_id FROM public.outbox_events WHERE id=$1",
    [(await f.reference(row.id)).eventId],
  );
  expect(event.rows[0]).toEqual({
    payload: { recordId: row.id, version: 4 },
    created_by: f.admin.identityId,
    school_id: submitted.schoolId,
  });
  const repeat = await f.request(
    `/onboarding/${row.id}/submit`,
    "POST",
    { version: row.version },
    f.admin.token,
    key,
  );
  expect(repeat.status).toBe(409);
  expect(
    ((await repeat.json()) as { data: { schoolId: string } }).data.schoolId,
  ).toBe(submitted.schoolId);
  expect(
    (
      await f.request(`/onboarding/${row.id}/submit`, "POST", {
        version: row.version,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await f.request(`/onboarding/${row.id}`, "PATCH", {
        step: 1,
        version: submitted.version,
        data: row.school,
      })
    ).status,
  ).toBe(400);
});

it("两份同标识码草稿并发提交仅一份成功，失败方不遗留半成品组织和任务", async () => {
  const a = await f.prepared("7777777777"),
    b = await f.prepared("7777777777");
  const results = await Promise.all(
    [a, b].map((row) =>
      f.request(`/onboarding/${row.id}/submit`, "POST", {
        version: row.version,
      }),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    (
      await f.pool.query("SELECT id FROM public.orgs WHERE name=$1", [
        a.school?.name,
      ])
    ).rowCount,
  ).toBe(1);
  const current = await Promise.all([f.detail(a.id), f.detail(b.id)]);
  expect(
    current.filter((row) => row.status === "draft" && row.schoolId === null),
  ).toHaveLength(1);
});

it("事件写入失败整体回滚学校、服务、任务、草稿状态与编号", async () => {
  const row = await f.prepared();
  const before = await f.pool.query(
    "SELECT count(*)::int AS total FROM public.tasks",
  );
  await f.pool.query(`CREATE FUNCTION public.reject_onboarding_event() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.topic='onboarding.provision.requested' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_onboarding_event BEFORE INSERT ON public.outbox_events FOR EACH ROW EXECUTE FUNCTION public.reject_onboarding_event()`);
  try {
    expect(
      (
        await f.request(`/onboarding/${row.id}/submit`, "POST", {
          version: row.version,
        })
      ).status,
    ).toBe(500);
  } finally {
    await f.pool.query(
      "DROP TRIGGER reject_onboarding_event ON public.outbox_events; DROP FUNCTION public.reject_onboarding_event()",
    );
  }
  expect((await f.detail(row.id)).status).toBe("draft");
  expect((await f.detail(row.id)).schoolId).toBeNull();
  expect(
    (
      await f.pool.query("SELECT id FROM public.orgs WHERE name=$1", [
        row.school?.name,
      ])
    ).rowCount,
  ).toBe(0);
  expect(
    (await f.pool.query("SELECT count(*)::int AS total FROM public.tasks"))
      .rows,
  ).toEqual(before.rows);
  expect((await f.submit(await f.detail(row.id))).status).toBe("queued");
});

it("提交和重试严格区分功能权限及草稿归属，撤权与删除在幂等重放前检查", async () => {
  const row = await f.prepared();
  const other = await f.seed("company", "company-super-admin", f.admin.orgId);
  const empty = await f.seed("company", null);
  for (const path of ["submit", "retry"]) {
    expect(
      (
        await f.request(
          `/onboarding/${row.id}/${path}`,
          "POST",
          { version: row.version },
          f.admin.account,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await f.request(
          `/onboarding/${row.id}/${path}`,
          "POST",
          { version: row.version },
          empty.token,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.request(
          `/onboarding/${row.id}/${path}`,
          "POST",
          { version: row.version },
          other.token,
        )
      ).status,
    ).toBe(404);
  }
  const key = v7();
  await f.submit(row, false, key);
  await f.pool.query(
    "UPDATE public.onboarding_drafts SET deleted_at=now() WHERE id=$1",
    [row.id],
  );
  expect(
    (
      await f.request(
        `/onboarding/${row.id}/submit`,
        "POST",
        { version: row.version },
        f.admin.token,
        key,
      )
    ).status,
  ).toBe(404);
});

it("提交前重新核对区划、版本与完整步骤，合同不能直接生效", async () => {
  const incomplete = await f.request("/onboarding", "POST", {});
  const data = (await incomplete.json()) as { data: { id: string } };
  expect(
    (
      await f.request(`/onboarding/${data.data.id}/submit`, "POST", {
        version: 0,
      })
    ).status,
  ).toBe(400);
  const row = await f.prepared();
  expect(
    (
      await f.request(`/onboarding/${row.id}/submit`, "POST", {
        version: row.version - 1,
      })
    ).status,
  ).toBe(409);
  await f.pool.query("UPDATE public.regions SET status=0 WHERE code='990101'");
  try {
    expect(
      (
        await f.request(`/onboarding/${row.id}/submit`, "POST", {
          version: row.version,
        })
      ).status,
    ).toBe(400);
  } finally {
    await f.pool.query(
      "UPDATE public.regions SET status=1 WHERE code='990101'",
    );
  }
  expect((await f.detail(row.id)).schoolId).toBeNull();
});

it("开通选项接口只返回本人真实操作能力与本公司启用负责身份", async () => {
  const own = await f.request("/onboarding/options");
  expect(own.status).toBe(200);
  const ownData = (
    (await own.json()) as {
      data: {
        allowedActions: string[];
        sales: { id: string; name: string }[];
      };
    }
  ).data;
  expect(ownData).toMatchObject({
    allowedActions: ["create", "update"],
    sales: expect.arrayContaining([
      { id: f.admin.identityId, name: "角色测试" },
    ]),
  });
  const other = await f.seed("company", "company-super-admin", f.admin.orgId);
  expect(
    (await f.request("/onboarding/options", "GET", undefined, other.token))
      .status,
  ).toBe(200);
  const limited = await f.seed("company", null, f.admin.orgId);
  expect(
    (await f.request("/onboarding/options", "GET", undefined, limited.token))
      .status,
  ).toBe(403);
  const roleId = await f.role(limited.identityId, f.admin.orgId, "all");
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=$1 AND app_code='platform' AND feature_code='onboarding'",
    [roleId],
  );
  const readonly = await f.request(
    "/onboarding/options",
    "GET",
    undefined,
    limited.token,
  );
  expect(readonly.status).toBe(200);
  expect(((await readonly.json()) as { data: unknown }).data).toEqual({
    allowedActions: [],
    sales: [],
  });
  const outside = await f.seed("company", "company-super-admin");
  const disabled = await f.seed("company", null, f.admin.orgId);
  await f.pool.query("UPDATE public.identities SET status=0 WHERE id=$1", [
    disabled.identityId,
  ]);
  const refreshed = await f.request("/onboarding/options");
  const sales = (
    (await refreshed.json()) as { data: { sales: { id: string }[] } }
  ).data.sales.map((row) => row.id);
  expect(sales).toContain(other.identityId);
  expect(sales).not.toContain(outside.identityId);
  expect(sales).not.toContain(disabled.identityId);
});
