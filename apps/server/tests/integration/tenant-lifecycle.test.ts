import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import {
  apiResponseSchema,
  fileDownloadSchema,
  successResponseSchema,
  tenantExportResultSchema,
  tenantSchema,
  todoSchema,
} from "@smart-sport/contracts";
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from "testcontainers";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { TenantMigrator } from "../../src/infra/tenant/index.js";
import { TenantsExecutionService } from "../../src/modules/platform/tenants/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let minio: StartedTestContainer;
let client: S3Client;
const bucket = "test-tenant-lifecycle";

beforeAll(async () => {
  const access = randomBytes(12).toString("hex");
  const secret = randomBytes(24).toString("hex");
  minio = await new GenericContainer("smart-sport-minio:2025-10-15")
    .withEnvironment({ MINIO_ROOT_USER: access, MINIO_ROOT_PASSWORD: secret })
    .withCommand(["server", "/data"])
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forHttp("/minio/health/live", 9000))
    .start();
  const endpoint = `http://${minio.getHost()}:${minio.getMappedPort(9000)}`;
  client = new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: access, secretAccessKey: secret },
  });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  f = await roleManagementFixture(false, {
    S3_ENDPOINT: endpoint,
    S3_REGION: "us-east-1",
    S3_BUCKET: bucket,
    S3_ACCESS_KEY_ID: access,
    S3_SECRET_ACCESS_KEY: secret,
  });
}, 180000);

afterAll(async () => {
  await f?.stop();
  client?.destroy();
  await minio?.stop();
}, 30000);

async function provisionSchool(schoolId: string) {
  await f.pool.query(
    "INSERT INTO public.orgs(id,type,name,code,region_code) VALUES($1,'school','租户生命周期测试学校',$1::uuid::text,'990000')",
    [schoolId],
  );
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办')",
    [
      schoolId,
      String(7200000000 + Math.floor(Math.random() * 100000000)),
      [2],
      { "2": 3 },
    ],
  );
  const migrator = f.app.get(TenantMigrator);
  const result = await migrator.provisionSchool(schoolId);
  if (result.status !== "active") throw new Error("测试学校建库失败");
}

/** 公司自定义角色：只授予平台指定功能与动作，范围取角色档位 all。 */
async function companyActor(actions: Record<string, string[]>, orgId?: string) {
  const base = await f.seed("company", null, orgId);
  const roleId = v7();
  const mapping = JSON.stringify(actions);
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','company',$2,$1::uuid::text,'租户生命周期验收角色','all',id FROM public.roles WHERE code='company-super-admin'`,
    [roleId, base.orgId],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions)
     SELECT $1, f.app_code, f.code,
       CASE WHEN f.app_code='platform' AND $2::jsonb ? f.code THEN 'custom' ELSE 'none' END,
       CASE WHEN f.app_code='platform' AND $2::jsonb ? f.code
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

async function runTenantExport(taskId: string) {
  const { rows } = await f.pool.query(
    `SELECT e.id FROM public.outbox_events e
       JOIN public.tenant_export_requests r ON r.id::text = e.payload->>'recordId'
      WHERE r.task_id=$1 AND e.topic='tenant.export.requested'`,
    [taskId],
  );
  const eventId = rows[0]?.id as string | undefined;
  const datasource = "default";
  if (!eventId) throw new Error("未找到租户导出事件");
  const execution = f.app.get(TenantsExecutionService);
  await execution.execute({ datasource, eventId });
}

function readZipEntries(buffer: Buffer) {
  const eocd = buffer.length - 22;
  expect(buffer.readUInt32LE(eocd)).toBe(0x06054b50);
  const count = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map<string, Buffer>();
  let cursor = centralOffset;
  for (let i = 0; i < count; i += 1) {
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString("utf8");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const extraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + extraLength;
    entries.set(
      name,
      inflateRawSync(buffer.subarray(dataStart, dataStart + compressedSize)),
    );
    cursor += 46 + nameLength;
  }
  return entries;
}

async function downloadZip(token: string, fileId: string) {
  const response = await f.request(
    `/platform/files/${fileId}/url`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  const { url } = successResponseSchema(fileDownloadSchema).parse(
    await response.json(),
  ).data;
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

it("导出生成压缩包与交付待办，归档后仍可导出，他人确认交付后可销毁", async () => {
  const schoolId = v7();
  await provisionSchool(schoolId);
  const schemaName = `school_${schoolId.replaceAll("-", "")}`;
  const exporter = await companyActor({
    onboarding: ["view"],
    subscription: ["view", "update", "approve"],
  });
  const sharedOrg = exporter.orgId;
  const approver = await companyActor(
    {
      onboarding: ["view"],
      subscription: ["view", "approve"],
    },
    sharedOrg,
  );
  const destroyer = await companyActor(
    {
      onboarding: ["view"],
      subscription: ["view", "approve"],
    },
    sharedOrg,
  );
  const viewerOnly = await companyActor({ onboarding: ["view"] }, sharedOrg);

  // 无更新权限的导出被拒
  const denied = await f.request(
    `/tenants/${schoolId}/export`,
    "POST",
    {},
    viewerOnly.token,
  );
  expect(denied.status).toBe(403);
  expect(apiResponseSchema.parse(await denied.json()).code).toBe(11101);

  // 登记导出并等价消费 worker 事件
  const created = await f.request(
    `/tenants/${schoolId}/export`,
    "POST",
    {},
    exporter.token,
  );
  if (created.status !== 201)
    throw new Error(
      `导出登记失败：${JSON.stringify(await created.clone().json())}`,
    );
  expect(created.status).toBe(201);
  const { task } = successResponseSchema(tenantExportResultSchema).parse(
    await created.json(),
  ).data;
  await runTenantExport(task.id);

  const taskRow = (
    await f.pool.query(
      "SELECT status, result_file_id FROM public.tasks WHERE id=$1",
      [task.id],
    )
  ).rows[0];
  expect(taskRow?.status).toBe("succeeded");
  const fileId = taskRow?.result_file_id as string;
  expect(fileId).toBeTruthy();

  const manifestRow = (
    await f.pool.query(
      "SELECT status, row_count, delivery_todo_id FROM public.tenant_export_requests WHERE task_id=$1",
      [task.id],
    )
  ).rows[0];
  expect(manifestRow?.status).toBe("done");

  const zip = readZipEntries(await downloadZip(exporter.token, fileId));
  const manifest = JSON.parse(
    zip.get("manifest.json")?.toString("utf8") ?? "{}",
  ) as Record<string, unknown>;
  expect(manifest.schoolId).toBe(schoolId);
  expect(manifest.formatVersion).toBe(1);
  for (const table of [
    "colleges",
    "majors",
    "classes",
    "teaching_classes",
    "students",
    "teaching_class_students",
    "student_enrollments",
    "teacher_profiles",
    "teacher_assignments",
    "_migrations",
  ]) {
    expect(zip.has(`tables/${table}.json`), table).toBe(true);
  }

  // 详情：交付待办尚未批准，销毁动作不可见
  const before = successResponseSchema(tenantSchema).parse(
    await (
      await f.request(`/tenants/${schoolId}`, "GET", undefined, exporter.token)
    ).json(),
  ).data;
  expect(before.deliveryConfirmed).toBe(false);
  expect(before.allowedActions).not.toContain("destroy");

  const todoId = manifestRow?.delivery_todo_id as string;
  expect(todoId).toBeTruthy();

  // 发起人不能自审交付
  const selfApprove = await f.request(
    `/todos/${todoId}/approve`,
    "POST",
    { version: 0, comment: "确认交付" },
    exporter.token,
  );
  expect(selfApprove.status).toBe(403);
  expect(apiResponseSchema.parse(await selfApprove.json()).code).toBe(13004);

  // 无已批准交付时销毁一律被前置校验拒绝（13005）；批准后再验发起人禁止销毁（13004）
  const destroyByExporter = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: before.version },
    exporter.token,
  );
  expect(destroyByExporter.status).toBe(409);
  expect(apiResponseSchema.parse(await destroyByExporter.json()).code).toBe(
    13005,
  );

  const destroyEarly = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: before.version },
    destroyer.token,
  );
  expect(destroyEarly.status).toBe(409);
  expect(apiResponseSchema.parse(await destroyEarly.json()).code).toBe(13005);

  // 他人批准交付待办；处理人不能是发起人，这里用 approver
  const approved = await f.request(
    `/todos/${todoId}/approve`,
    "POST",
    { version: 0, comment: "已核对全量导出包，确认交付" },
    approver.token,
  );
  expect(approved.status).toBe(200);
  const todo = successResponseSchema(todoSchema).parse(
    await approved.json(),
  ).data;
  expect(todo.status).toBe("approved");

  // 发起人不能执行销毁（自己导出的包不能由自己确认后销毁）
  const afterApprove = successResponseSchema(tenantSchema).parse(
    await (
      await f.request(`/tenants/${schoolId}`, "GET", undefined, exporter.token)
    ).json(),
  ).data;
  const destroyByOwner = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: afterApprove.version },
    exporter.token,
  );
  expect(destroyByOwner.status).toBe(403);
  expect(apiResponseSchema.parse(await destroyByOwner.json()).code).toBe(13004);

  // 版本冲突被拒
  const stale = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: before.version - 1 },
    destroyer.token,
  );
  expect(stale.status).toBe(409);
  expect(apiResponseSchema.parse(await stale.json()).code).toBe(90002);

  // 归档学校库：登记状态变为 archived，数据仍在
  const current = successResponseSchema(tenantSchema).parse(
    await (
      await f.request(`/tenants/${schoolId}`, "GET", undefined, exporter.token)
    ).json(),
  ).data;
  const archived = await f.request(
    `/tenants/${schoolId}/archive`,
    "POST",
    { version: current.version },
    exporter.token,
  );
  expect(archived.status).toBe(200);
  const archivedBody = successResponseSchema(tenantSchema).parse(
    await archived.json(),
  ).data;
  expect(archivedBody.status).toBe("archived");
  expect(archivedBody.deliveryConfirmed).toBe(true);

  // 归档后仍可再次导出（先导出再销毁的主流程）
  const second = await f.request(
    `/tenants/${schoolId}/export`,
    "POST",
    {},
    exporter.token,
  );
  expect(second.status).toBe(201);
  const secondTask = successResponseSchema(tenantExportResultSchema).parse(
    await second.json(),
  ).data.task;
  await runTenantExport(secondTask.id);
  const secondRow = (
    await f.pool.query(
      "SELECT status FROM public.tenant_export_requests WHERE task_id=$1",
      [secondTask.id],
    )
  ).rows[0];
  expect(secondRow?.status).toBe("done");

  // 销毁：schema 删除、登记 destroyed、审计留痕
  const latest = successResponseSchema(tenantSchema).parse(
    await (
      await f.request(`/tenants/${schoolId}`, "GET", undefined, destroyer.token)
    ).json(),
  ).data;
  expect(latest.allowedActions).toContain("destroy");
  const destroyed = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: latest.version },
    destroyer.token,
  );
  expect(destroyed.status).toBe(200);
  const destroyedBody = successResponseSchema(tenantSchema).parse(
    await destroyed.json(),
  ).data;
  expect(destroyedBody.status).toBe("destroyed");

  const schemaExists = (
    await f.pool.query("SELECT 1 FROM pg_namespace WHERE nspname=$1", [
      schemaName,
    ])
  ).rowCount;
  expect(schemaExists).toBe(0);
  const audit = (
    await f.pool.query(
      "SELECT action FROM public.audit_logs WHERE school_id=$1 AND action='tenant.destroy'",
      [schoolId],
    )
  ).rows;
  expect(audit.length).toBeGreaterThan(0);

  // 已销毁再销毁被状态校验拒绝
  const again = await f.request(
    `/tenants/${schoolId}/destroy`,
    "POST",
    { version: destroyedBody.version },
    destroyer.token,
  );
  expect(again.status).toBe(409);
  expect(apiResponseSchema.parse(await again.json()).code).toBe(13006);
}, 180000);
