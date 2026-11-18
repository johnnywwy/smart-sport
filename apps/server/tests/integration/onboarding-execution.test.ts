import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolMigrationDirectory } from "../../src/infra/tenant/index.js";
import { createOutboxServices } from "../../src/modules/foundation/outbox/index.js";
import { createOnboardingExecution } from "../../src/modules/platform/onboarding/index.js";
import { onboardingFixture } from "../helpers/onboarding.js";

let f: Awaited<ReturnType<typeof onboardingFixture>>;
const directories: string[] = [];
beforeAll(async () => {
  f = await onboardingFixture();
}, 120000);
afterAll(async () => {
  for (const path of directories)
    await rm(path, { recursive: true, force: true });
  await f?.stop();
}, 30000);
async function failedMigration() {
  const path = await mkdtemp(`${tmpdir()}/onboarding-failure-`);
  directories.push(path);
  const directory = pathToFileURL(`${path}/`);
  await writeFile(
    new URL("0001_create_school_base.sql", directory),
    await readFile(
      new URL("0001_create_school_base.sql", schoolMigrationDirectory),
    ),
  );
  await writeFile(
    new URL("0002_injected_failure.sql", directory),
    "SELECT 1/0",
  );
  return directory;
}
async function task(id: string | null) {
  return (
    await f.pool.query<{ status: string; progress: number }>(
      "SELECT status,progress FROM public.tasks WHERE id=$1",
      [id],
    )
  ).rows[0];
}
async function ensureBusinessTables(schoolId: string | null) {
  const result = await f.pool.query<{ tables: number }>(
    `SELECT count(*)::int AS tables FROM information_schema.tables t JOIN public.school_tenants st ON t.table_schema=st.schema_name
     WHERE st.school_id=$1 AND t.table_name IN ('colleges','majors','classes','teaching_classes','teaching_class_students','students','student_enrollments','teacher_profiles','teacher_assignments')`,
    [schoolId],
  );
  expect(result.rows[0]?.tables).toBe(9);
}

it("事件尚未入队时保留任务，重建执行器后可完成开通，进度和实际发起人审计一致", async () => {
  const row = await f.submit(await f.prepared()),
    reference = await f.reference(row.id);
  await createOutboxServices(f.sources).dispatcher.dispatch(
    async () => {
      throw new Error("queue unavailable");
    },
    () => {},
  );
  const before = await f.pool.query(
    "SELECT status,attempts FROM public.outbox_events WHERE id=$1",
    [reference.eventId],
  );
  expect(before.rows[0]).toEqual({ status: "pending", attempts: 1 });
  await createOnboardingExecution(f.sources).execute(reference);
  const ready = await f.detail(row.id);
  expect(ready.status).toBe("administrator");
  expect(ready.step).toBe(5);
  expect(ready.progress).toBe(100);
  expect(await task(row.taskId)).toEqual({
    status: "succeeded",
    progress: 100,
  });
  await ensureBusinessTables(row.schoolId);
  const audit = await f.pool.query(
    "SELECT user_id,identity_id,org_id FROM public.audit_logs WHERE school_id=$1 AND action='tenant.provision'",
    [row.schoolId],
  );
  expect(audit.rows).toEqual([
    {
      user_id: f.admin.userId,
      identity_id: f.admin.identityId,
      org_id: f.admin.orgId,
    },
  ]);
  await f.execution.execute(reference);
  expect(
    (
      await f.pool.query(
        "SELECT id FROM public.audit_logs WHERE school_id=$1 AND action='tenant.provision'",
        [row.schoolId],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    (
      await f.pool.query(
        "SELECT * FROM public.outbox_consumptions WHERE event_id=$1",
        [reference.eventId],
      )
    ).rowCount,
  ).toBe(1);
});

it("真实迁移失败整校回滚，单独重试保留学校、资料与服务期，旧事件不能覆盖新任务", async () => {
  const row = await f.submit(await f.prepared()),
    reference = await f.reference(row.id);
  const original = await f.pool.query(
    "SELECT id,service_start,service_end FROM public.school_subscriptions WHERE school_id=$1",
    [row.schoolId],
  );
  await f.execution.execute(reference, { directory: await failedMigration() });
  expect(await f.schemaExists(row.schoolId)).toBe(false);
  const failed = await f.detail(row.id);
  expect(failed.status).toBe("provision_failed");
  expect(failed.error).toBe("学校库开通失败，可重试而不必重新填写资料");
  expect(failed.allowedActions).toEqual(["retry"]);
  expect((await task(row.taskId))?.status).toBe("failed");
  const next = await f.submit(failed, true),
    nextReference = await f.reference(row.id);
  expect(next.schoolId).toBe(row.schoolId);
  expect(next.taskId).not.toBe(row.taskId);
  expect(next.school).toEqual(row.school);
  expect(nextReference.eventId).not.toBe(reference.eventId);
  await f.execution.execute(reference);
  expect((await f.detail(row.id)).taskId).toBe(next.taskId);
  await f.execution.execute(nextReference);
  expect((await f.detail(row.id)).status).toBe("administrator");
  expect(
    (
      await f.pool.query(
        "SELECT id,service_start,service_end FROM public.school_subscriptions WHERE school_id=$1",
        [row.schoolId],
      )
    ).rows,
  ).toEqual(original.rows);
  await ensureBusinessTables(row.schoolId);
});

it("DDL已提交但结果写回失败，重新执行安全恢复且不重复成功审计", async () => {
  const row = await f.submit(await f.prepared()),
    reference = await f.reference(row.id);
  await f.pool.query(`CREATE FUNCTION public.reject_onboarding_finish() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.action='onboarding.provision.succeeded' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_onboarding_finish BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.reject_onboarding_finish()`);
  try {
    await expect(f.execution.execute(reference)).rejects.toThrow();
  } finally {
    await f.pool.query(
      "DROP TRIGGER reject_onboarding_finish ON public.audit_logs; DROP FUNCTION public.reject_onboarding_finish()",
    );
  }
  expect(await f.schemaExists(row.schoolId)).toBe(true);
  expect((await f.detail(row.id)).status).toBe("provisioning");
  expect((await task(row.taskId))?.status).toBe("running");
  expect(
    (
      await f.pool.query(
        "SELECT * FROM public.outbox_consumptions WHERE event_id=$1",
        [reference.eventId],
      )
    ).rowCount,
  ).toBe(0);
  await createOnboardingExecution(f.sources).execute(reference);
  expect((await f.detail(row.id)).status).toBe("administrator");
  expect(
    (
      await f.pool.query(
        "SELECT * FROM public.audit_logs WHERE action='tenant.provision' AND school_id=$1",
        [row.schoolId],
      )
    ).rowCount,
  ).toBe(1);
});

it("并发重复消费者不耗尽连接池，仅登记一次结果；取消排队任务不会执行DDL", async () => {
  const row = await f.submit(await f.prepared()),
    reference = await f.reference(row.id);
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => f.execution.execute(reference)),
  );
  expect(results.some((r) => r.status === "fulfilled")).toBe(true);
  expect((await f.detail(row.id)).status).toBe("administrator");
  expect(
    (
      await f.pool.query(
        "SELECT * FROM public.outbox_consumptions WHERE event_id=$1",
        [reference.eventId],
      )
    ).rowCount,
  ).toBe(1);
  const cancelled = await f.submit(await f.prepared());
  const taskResponse = await f.request(`/tasks/${cancelled.taskId}`);
  const body = (await taskResponse.json()) as { data: { version: number } };
  expect(
    (
      await f.request(`/tasks/${cancelled.taskId}/cancel`, "POST", {
        version: body.data.version,
      })
    ).status,
  ).toBe(200);
  await f.execution.execute(await f.reference(cancelled.id));
  expect(await f.schemaExists(cancelled.schoolId)).toBe(false);
  expect((await task(cancelled.taskId))?.status).toBe("cancelled");
  expect((await f.detail(cancelled.id)).status).toBe("provision_failed");
  const retry = await f.submit(await f.detail(cancelled.id), true);
  await f.execution.execute(await f.reference(retry.id));
  expect((await f.detail(retry.id)).status).toBe("administrator");
});

it("拒绝非平台数据源和主题不匹配事件，伪造引用不能开库", async () => {
  const row = await f.submit(await f.prepared()),
    reference = await f.reference(row.id);
  await expect(
    f.execution.execute({ ...reference, datasource: "other" }),
  ).rejects.toThrow();
  const unrelated = await f.pool.query<{ id: string }>(
    "SELECT id FROM public.outbox_events WHERE topic='subscription.changed' AND school_id=$1",
    [row.schoolId],
  );
  await expect(
    f.execution.execute({
      datasource: "default",
      eventId: unrelated.rows[0]?.id ?? "",
    }),
  ).rejects.toThrow();
  expect(await f.schemaExists(row.schoolId)).toBe(false);
});
