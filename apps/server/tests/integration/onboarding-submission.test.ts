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

it("提交前重新核对区划与完整步骤，旧版本拒绝", async () => {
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

it("合同提交建校建档但不建服务，审核通过后转入开通并可完成建库", async () => {
  const row = await f.preparedContract();
  const approver = await f.subscriptionApprover();
  const submitted = await f.submit(row);
  expect(submitted.status).toBe("review");
  expect(submitted.step).toBe(3);
  expect(submitted.schoolId).not.toBeNull();
  expect(submitted.taskId).toBeNull();
  const schoolId = submitted.schoolId;
  if (!schoolId) throw new Error("合同提交学校ID缺失");
  const { rows } = await f.pool.query(
    `SELECT (SELECT count(*)::int FROM public.school_profiles WHERE school_id=$1) AS profiles,
     (SELECT count(*)::int FROM public.school_subscriptions WHERE school_id=$1) AS services,
     (SELECT count(*)::int FROM public.tasks WHERE school_id=$1) AS tasks`,
    [schoolId],
  );
  expect(rows[0]).toEqual({ profiles: 1, services: 0, tasks: 0 });
  const pending = await f.pool.query(
    `SELECT id,version,type,status,contract_no,onboarding_draft_id FROM public.school_subscription_requests WHERE school_id=$1 AND status='pending'`,
    [schoolId],
  );
  expect(pending.rowCount).toBe(1);
  expect(pending.rows[0]).toMatchObject({
    type: "open",
    status: "pending",
    contract_no:
      row.service?.mode === "contract" ? row.service.contractNo : null,
    onboarding_draft_id: row.id,
  });
  const requestId = pending.rows[0].id as string;
  const requestVersion = pending.rows[0].version as number;
  const todo = await f.pool.query(
    "SELECT status,type FROM public.todos WHERE ref_id=$1",
    [requestId],
  );
  expect(todo.rows[0]).toMatchObject({
    status: "pending",
    type: "subscription_review",
  });
  // 等待审核期间不能再次提交或修改。
  expect(
    (
      await f.request(`/onboarding/${row.id}/submit`, "POST", {
        version: submitted.version,
      })
    ).status,
  ).toBe(400);
  const approved = await f.request(
    `/subscriptions/${schoolId}/requests/${requestId}/approve`,
    "POST",
    { version: requestVersion, comment: "合同已核对" },
    approver.token,
  );
  expect(approved.status).toBe(200);
  const queued = await f.detail(row.id);
  expect(queued.status).toBe("queued");
  expect(queued.step).toBe(4);
  expect(queued.taskId).not.toBeNull();
  const services = await f.pool.query(
    "SELECT contract_no FROM public.school_subscriptions WHERE school_id=$1 AND deleted_at IS NULL",
    [schoolId],
  );
  expect(services.rowCount).toBe(1);
  expect(services.rows[0].contract_no).toBe(
    row.service?.mode === "contract" ? row.service.contractNo : null,
  );
  await f.execution.execute(await f.reference(row.id));
  const done = await f.detail(row.id);
  expect(done.status).toBe("administrator");
  expect(done.step).toBe(5);
  expect(await f.schemaExists(schoolId)).toBe(true);
});

it("合同审核驳回回到草稿保留原因，修改后重提复用原学校", async () => {
  const row = await f.preparedContract();
  const approver = await f.subscriptionApprover();
  const submitted = await f.submit(row);
  const schoolId = submitted.schoolId;
  if (!schoolId) throw new Error("合同提交学校ID缺失");
  const pending = await f.pool.query(
    "SELECT id,version FROM public.school_subscription_requests WHERE school_id=$1 AND status='pending'",
    [schoolId],
  );
  const rejected = await f.request(
    `/subscriptions/${schoolId}/requests/${pending.rows[0].id}/reject`,
    "POST",
    { version: pending.rows[0].version, comment: "合同编号需补正后重提" },
    approver.token,
  );
  expect(rejected.status).toBe(200);
  const draft = await f.detail(row.id);
  expect(draft.status).toBe("draft");
  expect(draft.step).toBe(3);
  expect(draft.error).toBe("合同编号需补正后重提");
  expect(draft.schoolId).toBe(schoolId);
  const corrected = {
    ...(row.service as NonNullable<typeof row.service>),
    contractNo:
      row.service?.mode === "contract"
        ? `${row.service.contractNo}-A`
        : "HT-CORRECTED",
  };
  const saved = await f.request(`/onboarding/${row.id}`, "PATCH", {
    step: 3,
    version: draft.version,
    data: corrected,
  });
  expect(saved.status).toBe(200);
  const again = await f.detail(row.id);
  const resubmitted = await f.submit(again);
  expect(resubmitted.status).toBe("review");
  expect(resubmitted.schoolId).toBe(schoolId);
  const orgs = await f.pool.query(
    "SELECT count(*)::int AS total FROM public.orgs WHERE id=$1",
    [schoolId],
  );
  expect(orgs.rows[0].total).toBe(1);
  const requests = await f.pool.query(
    "SELECT status FROM public.school_subscription_requests WHERE school_id=$1 ORDER BY created_at",
    [schoolId],
  );
  expect(requests.rows.map((r: { status: string }) => r.status)).toEqual([
    "rejected",
    "pending",
  ]);
});
