import {
  apiResponseSchema,
  opsFailedTasksSchema,
  opsOverviewSchema,
  opsQueueFailuresSchema,
  opsTenantMigrationsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { TenantMigrator } from "../../src/infra/tenant/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;

beforeAll(async () => {
  f = await roleManagementFixture();
}, 120000);

afterAll(async () => {
  await f?.stop();
}, 30000);

/** 公司自定义角色：授予 system 指定功能动作，其余平台功能不授予。 */
async function companyActor(actions: string[]) {
  const base = await f.seed("company", null);
  const roleId = v7();
  const mapping = JSON.stringify({ ops: actions });
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','company',$2,$1::uuid::text,'运维验收角色','all',id FROM public.roles WHERE code='company-super-admin'`,
    [roleId, base.orgId],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions)
     SELECT $1, f.app_code, f.code,
       CASE WHEN f.app_code='system' AND $2::jsonb ? f.code THEN 'custom' ELSE 'none' END,
       CASE WHEN f.app_code='system' AND $2::jsonb ? f.code
         THEN ARRAY(SELECT jsonb_array_elements_text($2::jsonb -> f.code))
         ELSE NULL END
     FROM public.features f`,
    [roleId, mapping],
  );
  await f.pool.query(
    "INSERT INTO public.identity_roles(identity_id,role_id) VALUES($1,$2)",
    [base.identityId, roleId],
  );
  return base;
}

async function seedFailedEvent() {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.outbox_events(id,topic,school_id,payload,status,attempts,version,last_error,next_retry_at)
     VALUES($1,'export.create.requested',$2,$3,'failed',11,3,'delivery_failed',NULL)`,
    [id, v7(), JSON.stringify({ recordId: v7(), version: 0 })],
  );
  return id;
}

it("运维面板计数、死信与迁移状态可读，重试闭环且无权限被拒", async () => {
  const viewer = await companyActor(["view"]);
  const operator = await companyActor(["view", "update"]);

  // 准备数据：一条死信、一个 failed 学校库、一个失败任务
  const eventId = await seedFailedEvent();

  const schoolId = v7();
  await f.pool.query(
    "INSERT INTO public.orgs(id,type,name,code,region_code) VALUES($1,'school','运维验收学校',$1::uuid::text,'990000')",
    [schoolId],
  );
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,'7300000001',$2,$3,'公办')",
    [schoolId, [2], JSON.stringify({ "2": 3 })],
  );
  const migrator = f.app.get(TenantMigrator);
  expect((await migrator.provisionSchool(schoolId)).status).toBe("active");
  await f.pool.query(
    "UPDATE public.school_tenants SET status='failed', last_error='学校迁移失败，请检查数据源、连接及登记权限', version=version+1 WHERE school_id=$1",
    [schoolId],
  );

  const taskId = v7();
  await f.pool.query(
    `INSERT INTO public.tasks(id,no,type,identity_id,org_id,school_id,status,progress,summary,error,started_at,finished_at)
     VALUES($1,'OPS-TASK-1','export',$2,$3,$4,'failed',100,'{}','任务执行失败，请重试或联系管理员',now(),now())`,
    [taskId, viewer.identityId, viewer.orgId, schoolId],
  );

  // 概览计数
  const overviewRes = await f.request(
    "/ops/overview",
    "GET",
    undefined,
    viewer.token,
  );
  expect(overviewRes.status).toBe(200);
  const overview = successResponseSchema(opsOverviewSchema).parse(
    await overviewRes.json(),
  ).data;
  expect(overview.queueFailedCount).toBeGreaterThanOrEqual(1);
  expect(overview.tenantAttentionCount).toBeGreaterThanOrEqual(1);
  expect(overview.failedTaskCount).toBeGreaterThanOrEqual(1);

  // 死信列表只带最小字段
  const queueRes = await f.request(
    "/ops/queue-failures",
    "GET",
    undefined,
    viewer.token,
  );
  expect(queueRes.status).toBe(200);
  const queue = successResponseSchema(opsQueueFailuresSchema).parse(
    await queueRes.json(),
  ).data;
  const failure = queue.items.find((item) => item.id === eventId);
  expect(failure?.topic).toBe("export.create.requested");
  expect(failure?.attempts).toBe(11);
  // 只读角色行不带重试动作，页面据此不渲染按钮（与接口 403 双重收口）。
  expect(failure?.allowedActions).toEqual([]);
  expect(queue.sources).toContain("default");

  // 只读角色重置死信被拒
  const deniedRetry = await f.request(
    `/ops/queue-failures/default/${eventId}/retry`,
    "POST",
    {},
    viewer.token,
  );
  expect(deniedRetry.status).toBe(403);
  expect(apiResponseSchema.parse(await deniedRetry.json()).code).toBe(11101);

  // 运维角色重置死信：状态回到 pending、次数清零
  const retried = await f.request(
    `/ops/queue-failures/default/${eventId}/retry`,
    "POST",
    {},
    operator.token,
  );
  expect(retried.status).toBe(200);
  const after = (
    await f.pool.query(
      "SELECT status, attempts FROM public.outbox_events WHERE id=$1",
      [eventId],
    )
  ).rows[0];
  expect(after?.status).toBe("pending");
  expect(after?.attempts).toBe(0);

  // 不存在的死信返回 404
  const missing = await f.request(
    `/ops/queue-failures/default/${v7()}/retry`,
    "POST",
    {},
    operator.token,
  );
  expect(missing.status).toBe(404);
  expect(apiResponseSchema.parse(await missing.json()).code).toBe(90004);

  // 迁移状态：failed 学校可见且可重试
  const migrationsRes = await f.request(
    "/ops/tenant-migrations",
    "GET",
    undefined,
    viewer.token,
  );
  expect(migrationsRes.status).toBe(200);
  const migrations = successResponseSchema(opsTenantMigrationsSchema).parse(
    await migrationsRes.json(),
  ).data;
  const row = migrations.items.find((item) => item.schoolId === schoolId);
  expect(row?.status).toBe("failed");
  expect(row?.canRetry).toBe(true);
  expect(row?.allowedActions).toEqual([]);

  // 版本冲突被拒
  const stale = await f.request(
    `/ops/tenant-migrations/${schoolId}/retry`,
    "POST",
    { version: (row?.version ?? 0) - 1 },
    operator.token,
  );
  expect(stale.status).toBe(409);
  expect(apiResponseSchema.parse(await stale.json()).code).toBe(90002);

  // 重试迁移成功：登记回到 active
  const migrationRetry = await f.request(
    `/ops/tenant-migrations/${schoolId}/retry`,
    "POST",
    { version: row?.version },
    operator.token,
  );
  expect(migrationRetry.status).toBe(200);
  const tenantRow = (
    await f.pool.query(
      "SELECT status FROM public.school_tenants WHERE school_id=$1",
      [schoolId],
    )
  ).rows[0];
  expect(tenantRow?.status).toBe("active");

  // 失败任务列表
  const tasksRes = await f.request(
    "/ops/failed-tasks",
    "GET",
    undefined,
    viewer.token,
  );
  expect(tasksRes.status).toBe(200);
  const failed = successResponseSchema(opsFailedTasksSchema).parse(
    await tasksRes.json(),
  ).data;
  expect(failed.items.some((item) => item.id === taskId)).toBe(true);

  // 非公司身份无权查看
  const school = await f.seed("school", null);
  const schoolDenied = await f.request(
    "/ops/overview",
    "GET",
    undefined,
    school.token,
  );
  expect(schoolDenied.status).toBe(403);
});
