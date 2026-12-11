import { randomBytes, randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import {
  apiResponseSchema,
  collegeListSchema,
  importBatchSchema,
  importCapabilitiesSchema,
  importMutationResultSchema,
  importPreviewSchema,
  majorListSchema,
  scoreRecordListSchema,
  storedFileSchema,
  successResponseSchema,
  taskListSchema,
  teachingClassListSchema,
} from "@smart-sport/contracts";
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from "testcontainers";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { TenantMigrator } from "../../src/infra/tenant/index.js";
import {
  ImportsExecutionService,
  ImportsUndoExecutionService,
} from "../../src/modules/foundation/imports/index.js";
import { createJobExecutions } from "../../src/modules/foundation/jobs/job-execution.module.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let minio: StartedTestContainer;
let client: S3Client;
const bucket = "test-imports";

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
}, 120000);

afterAll(async () => {
  await f?.stop();
  client?.destroy();
  await minio?.stop();
}, 30000);

async function workbook() {
  const sheet = [
    {
      学号: "S-001",
      姓名: "导入学生",
      性别: "男",
      出生日期: "2012-01-02",
      证件类型: "居民身份证",
      证件号: "310101201201020011",
      班级显示名: "一年级(1)班",
    },
    {
      学号: "S-001",
      姓名: "重复学生",
      性别: "女",
      出生日期: "2012-01-03",
      证件类型: "居民身份证",
      证件号: "310101201201030022",
      班级显示名: "一年级(1)班",
    },
  ];
  return writeXlsxFile([
    {
      sheet: "学生",
      data: [
        Object.keys(sheet[0] ?? {}),
        ...sheet.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

async function uploadBuffer(
  token: string,
  schoolId: string,
  buffer: Buffer,
  filename: string,
) {
  const form = new FormData();
  form.set("purpose", "import");
  form.set(
    "file",
    new Blob([new Uint8Array(buffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    filename,
  );
  const response = await fetch(`${f.base}/api/v1/schools/${schoolId}/files`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": randomUUID(),
    },
    body: form,
  });
  expect(response.status).toBe(201);
  return successResponseSchema(storedFileSchema).parse(await response.json())
    .data;
}

async function upload(token: string, schoolId: string, filename = "学生.xlsx") {
  return uploadBuffer(token, schoolId, await workbook(), filename);
}

async function studentWorkbookWithUnknownClass() {
  const sheet = [
    {
      学号: "S-901",
      姓名: "缺班学生",
      性别: "男",
      出生日期: "2012-05-06",
      证件类型: "居民身份证",
      证件号: "310101201205060033",
      班级显示名: "不存在的一年级(9)班",
    },
  ];
  return writeXlsxFile([
    {
      sheet: "学生",
      data: [
        Object.keys(sheet[0] ?? {}),
        ...sheet.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

async function teachingClassWorkbook() {
  const sheet = [{ 教学班名称: "篮球选修班", 运动项目: "basketball" }];
  return writeXlsxFile([
    {
      sheet: "教学班",
      data: [
        Object.keys(sheet[0] ?? {}),
        ...sheet.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

async function provisionSchool(
  fixture: typeof f,
  schoolId: string,
  stages: number[] = [2],
) {
  const stageYears: Record<string, number> = {};
  for (const stage of stages) stageYears[String(stage)] = stage === 4 ? 4 : 3;
  await fixture.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办')",
    [
      schoolId,
      String(7100000000 + Math.floor(Math.random() * 100000000)),
      stages,
      stageYears,
    ],
  );
  const migrator = fixture.app.get(TenantMigrator);
  const result = await migrator.provisionSchool(schoolId);
  if (result.status !== "active") throw new Error("测试学校建库失败");
}

/**
 * 确认接口只登记批次与事件；测试显式消费 outbox 事件模拟 worker，
 * 再读取批次详情验证终态与失败行文件。
 */
async function runImport(token: string, schoolId: string, batchId: string) {
  const { rows } = await f.pool.query(
    "SELECT id FROM public.outbox_events WHERE topic='import.confirm.requested' AND payload->>'recordId'=$1",
    [batchId],
  );
  const eventId = rows[0]?.id as string | undefined;
  expect(eventId).toBeTruthy();
  await f.app
    .get(ImportsExecutionService)
    .execute({ datasource: "default", eventId: eventId as string });
  const detail = await f.request(
    `/schools/${schoolId}/imports/${batchId}`,
    "GET",
    undefined,
    token,
  );
  expect(detail.status).toBe(200);
  return successResponseSchema(importBatchSchema).parse(await detail.json())
    .data;
}

async function runUndo(token: string, schoolId: string, batchId: string) {
  const { rows } = await f.pool.query(
    "SELECT id FROM public.outbox_events WHERE topic='import.undo.requested' AND payload->>'recordId'=$1",
    [batchId],
  );
  const eventId = rows[0]?.id as string | undefined;
  expect(eventId).toBeTruthy();
  await f.app
    .get(ImportsUndoExecutionService)
    .execute({ datasource: "default", eventId: eventId as string });
  const detail = await f.request(
    `/schools/${schoolId}/imports/${batchId}`,
    "GET",
    undefined,
    token,
  );
  expect(detail.status).toBe(200);
  return successResponseSchema(importBatchSchema).parse(await detail.json())
    .data;
}

async function seedCalendar(fixture: typeof f, startYear: number) {
  const year = v7();
  const first = v7();
  const second = v7();
  await fixture.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date) VALUES($1,$2,$3,$4)",
    [
      year,
      `${startYear}学年`,
      `${startYear}-09-01T00:00:00+08:00`,
      `${startYear + 1}-08-31T00:00:00+08:00`,
    ],
  );
  await fixture.pool.query(
    "INSERT INTO public.semesters(id,academic_year_id,term,name,start_date,end_date) VALUES($1,$3,1,'第一学期',$4,$5),($2,$3,2,'第二学期',$6,$7)",
    [
      first,
      second,
      year,
      `${startYear}-09-01`,
      `${startYear + 1}-01-31`,
      `${startYear + 1}-02-01`,
      `${startYear + 1}-07-31`,
    ],
  );
  return { academicYearId: year, semesterId: first };
}

it("真实xlsx预览返回逐行有效、重复状态", async () => {
  const school = await f.seed("school", "school-admin");
  const file = await upload(school.token, school.orgId);
  const response = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=student&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(response.status).toBe(200);
  const preview = successResponseSchema(importPreviewSchema).parse(
    await response.json(),
  ).data;
  expect(preview.total).toBe(2);
  expect(preview.valid).toBe(1);
  expect(preview.duplicate).toBe(1);
  expect(preview.rows[1]?.status).toBe("duplicate");
});

it("预览隔离身份、学校与过期文件", async () => {
  const school = await f.seed("school", "school-admin");
  const otherIdentity = await f.seed("school", "school-admin", school.orgId);
  const foreign = await f.seed("school", "school-admin");
  const file = await upload(school.token, school.orgId);
  const path = `/schools/${school.orgId}/imports/preview?feature=student&fileId=${file.id}`;
  expect(
    (await f.request(path, "GET", undefined, otherIdentity.token)).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        `/schools/${foreign.orgId}/imports/preview?feature=student&fileId=${file.id}`,
        "GET",
        undefined,
        foreign.token,
      )
    ).status,
  ).toBe(404);
  await f.pool.query(
    "UPDATE public.files SET created_at=now()-interval '2 days', expires_at=now()-interval '1 second' WHERE id=$1",
    [file.id],
  );
  expect((await f.request(path, "GET", undefined, school.token)).status).toBe(
    404,
  );
});

it("导入权限按feature精确检查", async () => {
  const school = await f.seed("school", "school-pe-leader");
  const file = await upload(school.token, school.orgId);
  const response = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=teacher&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(response.status).toBe(403);
});

it("导入能力按feature精确返回，缺权限时整体拒绝", async () => {
  const admin = await f.seed("school", "school-admin");
  const optionsPath = (feature: string) =>
    `/schools/${admin.orgId}/imports/options?feature=${feature}`;
  const allowed = await f.request(
    optionsPath("teacher"),
    "GET",
    undefined,
    admin.token,
  );
  expect(allowed.status).toBe(200);
  expect(
    successResponseSchema(importCapabilitiesSchema).parse(await allowed.json())
      .data.canImport,
  ).toBe(true);
  // 临时保留学生导入、收回其它三项：应返回布尔值而不是整体 403，测完恢复。
  const selector =
    "app_code='school' AND feature_code IN ('teacher','class','teaching-class') AND role_id IN (SELECT role_id FROM public.identity_roles WHERE identity_id=$1)";
  const original = await f.pool.query(
    `SELECT role_id, feature_code, level FROM public.role_grants WHERE ${selector}`,
    [admin.identityId],
  );
  try {
    await f.pool.query(
      `UPDATE public.role_grants SET level='view' WHERE ${selector}`,
      [admin.identityId],
    );
    const downgraded = await f.request(
      optionsPath("teacher"),
      "GET",
      undefined,
      admin.token,
    );
    expect(downgraded.status).toBe(200);
    expect(
      successResponseSchema(importCapabilitiesSchema).parse(
        await downgraded.json(),
      ).data.canImport,
    ).toBe(false);
    const stillAllowed = await f.request(
      optionsPath("student"),
      "GET",
      undefined,
      admin.token,
    );
    expect(
      successResponseSchema(importCapabilitiesSchema).parse(
        await stillAllowed.json(),
      ).data.canImport,
    ).toBe(true);
  } finally {
    for (const row of original.rows) {
      await f.pool.query(
        "UPDATE public.role_grants SET level=$3 WHERE role_id=$1 AND app_code='school' AND feature_code=$2",
        [row.role_id, row.feature_code, row.level],
      );
    }
  }
  const leader = await f.seed("school", "school-pe-leader");
  expect(
    (
      await f.request(
        `/schools/${leader.orgId}/imports/options?feature=student`,
        "GET",
        undefined,
        leader.token,
      )
    ).status,
  ).toBe(403);
});

it("有失败行时返回可下载的失败行文件", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2031);
  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await studentWorkbookWithUnknownClass(),
    "缺班学生.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "student", fileId: file.id, ...term, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  expect(batch.failedCount).toBe(0);
  expect(batch.resultFileId).toBeNull();
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.status).toBe("done");
  expect(detail.skippedCount).toBe(1);
  expect(detail.resultFileId).not.toBeNull();
  const download = await f.request(
    `/schools/${school.orgId}/files/${detail.resultFileId}/url`,
    "GET",
    undefined,
    school.token,
  );
  expect(download.status).toBe(200);
  const tasks = await f.request(
    "/tasks?mine=true&page=1&pageSize=20",
    "GET",
    undefined,
    school.token,
  );
  expect(tasks.status).toBe(200);
  const importTask = successResponseSchema(taskListSchema)
    .parse(await tasks.json())
    .data.items.find((task) => task.type === "import");
  expect(importTask?.status).toBe("partial");
  expect(importTask?.progress).toBe(100);
  expect(importTask?.resultFileId).toBe(detail.resultFileId);
  expect(importTask?.summary.failed).toBe(1);
});

it("教学班导入确认写入真实数据并可撤销本批新增", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2026);
  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await teachingClassWorkbook(),
    "教学班.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "teaching-class", fileId: file.id, ...term, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  // 请求线程只登记 importing 批次：尚未写入教学班数据。
  const registered = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(
    successResponseSchema(importBatchSchema).parse(await registered.json()).data
      .status,
  ).toBe("importing");
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.createdCount).toBe(1);
  const query = `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const listPath = `/schools/${school.orgId}/teaching-classes?${query}&page=1&pageSize=20`;
  const listed = await f.request(listPath, "GET", undefined, school.token);
  expect(listed.status).toBe(200);
  expect(
    successResponseSchema(teachingClassListSchema)
      .parse(await listed.json())
      .data.items.map((item) => item.name),
  ).toContain("篮球选修班");

  const undo = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version },
    school.token,
  );
  const undoBody = await undo.json();
  expect(undo.status, JSON.stringify(undoBody)).toBe(201);
  // 请求线程只标记 undoing；逐条删除由 worker 消费执行。
  expect(
    successResponseSchema(importBatchSchema).parse(undoBody).data.status,
  ).toBe("undoing");
  const undone = await runUndo(school.token, school.orgId, batch.id);
  expect(undone.status).toBe("undone");
  expect(undone.undoneCount).toBe(1);
  expect(undone.undoSkipped).toHaveLength(0);
  const after = await f.request(listPath, "GET", undefined, school.token);
  expect(
    successResponseSchema(teachingClassListSchema).parse(await after.json())
      .data.items,
  ).toHaveLength(0);
});

it("同一导入事件重复消费不会重复写入业务数据", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2027);
  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await teachingClassWorkbook(),
    "教学班.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "teaching-class", fileId: file.id, ...term, version: 0 },
    school.token,
  );
  const batch = successResponseSchema(importMutationResultSchema).parse(
    await confirm.json(),
  ).data;
  const { rows } = await f.pool.query(
    "SELECT id FROM public.outbox_events WHERE topic='import.confirm.requested' AND payload->>'recordId'=$1",
    [batch.id],
  );
  const reference = {
    datasource: "default",
    eventId: rows[0].id as string,
  };
  const execution = f.app.get(ImportsExecutionService);
  await execution.execute(reference);
  await execution.execute(reference);
  const query = `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const listed = await f.request(
    `/schools/${school.orgId}/teaching-classes?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    school.token,
  );
  expect(
    successResponseSchema(teachingClassListSchema).parse(await listed.json())
      .data.items,
  ).toHaveLength(1);
});

it("worker 执行组合可在不加载 HTTP 应用的情况下独立装配", async () => {
  const database = {
    DATABASE_URL: f.pool.options.connectionString ?? "",
    EXTRA_DATASOURCES: {},
  };
  const executions = await createJobExecutions({
    config: f.config,
    database,
  });
  try {
    // worker 组合入口必须能在不加载 HTTP 应用的情况下独立装配两个执行器。
    expect(typeof executions.imports.execute).toBe("function");
    expect(typeof executions.exports.execute).toBe("function");
  } finally {
    await executions.close();
  }
}, 60000);

it("批次撤销超过24小时或重复撤销返回业务错误码", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2025);
  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await teachingClassWorkbook(),
    "教学班.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "teaching-class", fileId: file.id, ...term, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.status).toBe("done");
  await f.pool.query(
    "UPDATE public.import_batches SET expires_at=now()-interval '1 hour' WHERE id=$1",
    [batch.id],
  );
  const late = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version },
    school.token,
  );
  expect(late.status).toBe(409);
  expect(apiResponseSchema.parse(await late.json()).code).toBe(20301);

  await f.pool.query(
    "UPDATE public.import_batches SET expires_at=now()+interval '1 hour' WHERE id=$1",
    [batch.id],
  );
  const first = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version },
    school.token,
  );
  const firstBody = await first.json();
  expect(first.status, JSON.stringify(firstBody)).toBe(201);
  const repeat = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version + 1 },
    school.token,
  );
  expect(repeat.status).toBe(409);
  expect(apiResponseSchema.parse(await repeat.json()).code).toBe(20302);
});

async function collegeWorkbook() {
  const sheet = [{ 学院名称: "体育学院", 排序: 1 }];
  return writeXlsxFile([
    {
      sheet: "学院",
      data: [
        Object.keys(sheet[0] ?? {}),
        ...sheet.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

async function majorWorkbook(collegeName: string) {
  const sheet = [
    { 专业名称: "体育教育", 所属学院: collegeName },
    { 专业名称: "新专业", 所属学院: "不存在的学院" },
  ];
  return writeXlsxFile([
    {
      sheet: "专业",
      data: [
        Object.keys(sheet[0] ?? {}),
        ...sheet.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

it("学院导入确认写入真实数据并可撤销，仍有专业时撤销跳过", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId, [4]);
  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await collegeWorkbook(),
    "学院.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "college", fileId: file.id, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.status).toBe("done");
  expect(detail.createdCount).toBe(1);
  const listed = await f.request(
    `/schools/${school.orgId}/colleges?page=1&pageSize=20`,
    "GET",
    undefined,
    school.token,
  );
  expect(listed.status).toBe(200);
  const colleges = successResponseSchema(collegeListSchema).parse(
    await listed.json(),
  ).data;
  expect(colleges.items.map((item) => item.name)).toContain("体育学院");
  const collegeId = colleges.items[0]?.id;
  expect(collegeId).toBeTruthy();

  // 学院下已有专业时，撤销应跳过该学院而不是误删。
  await f.request(
    `/schools/${school.orgId}/majors`,
    "POST",
    { name: "体育教育", collegeId },
    school.token,
  );
  const undo = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version },
    school.token,
  );
  expect(undo.status).toBe(201);
  const undone = await runUndo(school.token, school.orgId, batch.id);
  expect(undone.status).toBe("undone");
  expect(undone.undoneCount).toBe(0);
  expect(undone.undoSkipped).toHaveLength(1);
  const stillListed = await f.request(
    `/schools/${school.orgId}/colleges?page=1&pageSize=20`,
    "GET",
    undefined,
    school.token,
  );
  expect(
    successResponseSchema(collegeListSchema)
      .parse(await stillListed.json())
      .data.items.map((item) => item.name),
  ).toContain("体育学院");
});

it("专业导入按学院名称匹配，学院不存在时该行失败", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId, [4]);
  const collegeFile = await uploadBuffer(
    school.token,
    school.orgId,
    await collegeWorkbook(),
    "学院.xlsx",
  );
  const collegeConfirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "college", fileId: collegeFile.id, version: 0 },
    school.token,
  );
  const collegeConfirmBody = await collegeConfirm.json();
  expect(collegeConfirm.status, JSON.stringify(collegeConfirmBody)).toBe(201);
  const collegeBatch = successResponseSchema(importMutationResultSchema).parse(
    collegeConfirmBody,
  ).data;
  await runImport(school.token, school.orgId, collegeBatch.id);

  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await majorWorkbook("体育学院"),
    "专业.xlsx",
  );
  const preview = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=major&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(preview.status).toBe(200);
  const previewData = successResponseSchema(importPreviewSchema).parse(
    await preview.json(),
  ).data;
  expect(previewData.total).toBe(2);

  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "major", fileId: file.id, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.status).toBe("done");
  expect(detail.createdCount).toBe(1);
  expect(detail.skippedCount).toBe(1);
  expect(detail.resultFileId).not.toBeNull();

  const listed = await f.request(
    `/schools/${school.orgId}/majors?page=1&pageSize=20`,
    "GET",
    undefined,
    school.token,
  );
  expect(listed.status).toBe(200);
  const majors = successResponseSchema(majorListSchema).parse(
    await listed.json(),
  ).data;
  expect(majors.items.map((item) => item.name)).toContain("体育教育");
  expect(majors.items.map((item) => item.name)).not.toContain("新专业");
});

async function scoreWorkbook(rows: Array<Record<string, string>>) {
  return writeXlsxFile([
    {
      sheet: "成绩",
      data: [
        Object.keys(rows[0] ?? {}),
        ...rows.map((row) => Object.values(row).map((c) => String(c))),
      ],
    },
  ]).toBuffer();
}

/**
 * 为成绩导入准备一所已开通学校：建班挂学生、种成绩标准。
 * 学生行直接写学校库（真实结构与生产一致），导入走真实接口链路。
 */
it("成绩导入按学号姓名核对并复用算分，姓名不符与非数字整行失败，撤销回收本批", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2033);
  const { rows: tenantRows } = await f.pool.query(
    "SELECT schema_name FROM public.school_tenants WHERE school_id=$1",
    [school.orgId],
  );
  const schemaName = String(tenantRows[0]?.schema_name ?? "");
  expect(schemaName).not.toBe("");
  const q = (name: string) => `"${schemaName.replaceAll('"', '""')}"."${name}"`;
  const classId = v7();
  const studentId = v7();
  const studentIndexId = v7();
  await f.pool.query(
    `INSERT INTO ${q("classes")}(id,stage,entry_year,class_no,status) VALUES($1,2,2030,1,1)`,
    [classId],
  );
  await f.pool.query(
    `INSERT INTO ${q("students")}(id,student_no,name,gender,birthday,id_type,id_card_enc,id_card_hash,class_id,status,student_index_id)
     VALUES($1,'S-SCORE-1','王小明',1,'2014-01-02T00:00:00+08:00','居民身份证','enc-test-hash',repeat('a',64),$2,'studying',$3)`,
    [studentId, classId, studentIndexId],
  );
  await f.pool.query(
    `INSERT INTO ${q("score_standards")}(id,sport_item_code,gender,stage_label,segments)
     VALUES($1,'rope-skipping',0,'初中段','[{"minRaw":100,"maxRaw":null,"score":90},{"minRaw":60,"maxRaw":100,"score":70},{"minRaw":0,"maxRaw":60,"score":40}]'::jsonb)`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_types(id,code,name) VALUES($1,'sport_item','运动项目') ON CONFLICT (code) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_items(id,type_code,value,label,sort,enabled,is_system)
     VALUES($1,'sport_item','rope-skipping','跳绳',1,true,true) ON CONFLICT (type_code,value) DO NOTHING`,
    [v7()],
  );

  const file = await uploadBuffer(
    school.token,
    school.orgId,
    await scoreWorkbook([
      {
        学号: "S-SCORE-1",
        姓名: "王小明",
        项目编码: "rope-skipping",
        原始成绩: "120",
        是否发布: "是",
      },
      {
        学号: "S-SCORE-1",
        姓名: "李小红",
        项目编码: "long-jump",
        原始成绩: "200",
        是否发布: "否",
      },
      {
        学号: "S-SCORE-1",
        姓名: "王小明",
        项目编码: "sit-and-reach",
        原始成绩: "abc",
        是否发布: "否",
      },
    ]),
    "成绩.xlsx",
  );
  const preview = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=score&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(preview.status).toBe(200);
  const previewData = successResponseSchema(importPreviewSchema).parse(
    await preview.json(),
  ).data;
  // 原始成绩非数字行在预览阶段即 invalid；另两行进确认后核对。
  expect(previewData.invalid).toBe(1);

  // 确认接口对含 invalid 的文件直接拒绝（90001），先改文件再确认。
  const confirmBad = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "score", fileId: file.id, ...term, version: 0 },
    school.token,
  );
  expect(confirmBad.status).toBe(400);

  const goodFile = await uploadBuffer(
    school.token,
    school.orgId,
    await scoreWorkbook([
      {
        学号: "S-SCORE-1",
        姓名: "王小明",
        项目编码: "rope-skipping",
        原始成绩: "120",
        是否发布: "是",
      },
      {
        学号: "S-SCORE-1",
        姓名: "李小红",
        项目编码: "long-jump",
        原始成绩: "80",
        是否发布: "否",
      },
    ]),
    "成绩2.xlsx",
  );
  const confirm = await f.request(
    `/schools/${school.orgId}/imports/confirm`,
    "POST",
    { feature: "score", fileId: goodFile.id, ...term, version: 0 },
    school.token,
  );
  const confirmBody = await confirm.json();
  expect(confirm.status, JSON.stringify(confirmBody)).toBe(201);
  const batch = successResponseSchema(importMutationResultSchema).parse(
    confirmBody,
  ).data;
  const detail = await runImport(school.token, school.orgId, batch.id);
  expect(detail.status).toBe("done");
  // 姓名一致行 1 条落库，姓名不符行整行失败并生成失败行文件。
  expect(detail.createdCount).toBe(1);
  expect(detail.skippedCount).toBe(1);
  expect(detail.resultFileId).not.toBeNull();

  const listed = await f.request(
    `/schools/${school.orgId}/scores/records?page=1&pageSize=20&academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    school.token,
  );
  expect(listed.status).toBe(200);
  const body = await listed.json();
  const { data } = successResponseSchema(scoreRecordListSchema).parse(body);
  expect(data.total).toBe(1);
  expect(data.items[0]?.score).toBe(90);
  expect(data.items[0]?.published).toBe(true);

  // 撤销本批：已发布的成绩随撤销软删回收。
  const undo = await f.request(
    `/schools/${school.orgId}/imports/${batch.id}/undo`,
    "POST",
    { version: detail.version },
    school.token,
  );
  expect(undo.status).toBe(201);
  const undone = await runUndo(school.token, school.orgId, batch.id);
  expect(undone.status).toBe("undone");
  expect(undone.undoneCount).toBe(1);
  const after = await f.request(
    `/schools/${school.orgId}/scores/records?page=1&pageSize=20&academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    school.token,
  );
  const afterData = successResponseSchema(scoreRecordListSchema).parse(
    await after.json(),
  ).data;
  expect(afterData.total).toBe(0);
});
