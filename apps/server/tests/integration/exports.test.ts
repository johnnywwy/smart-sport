import { randomBytes } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import {
  apiResponseSchema,
  classMutationResultSchema,
  collegeMutationResultSchema,
  exportOptionsSchema,
  exportResultSchema,
  fileDownloadSchema,
  successResponseSchema,
  taskSchema,
} from "@smart-sport/contracts";
import readXlsxFile from "read-excel-file/node";
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from "testcontainers";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { TenantMigrator } from "../../src/infra/tenant/index.js";
import { ExportsExecutionService } from "../../src/modules/foundation/exports/index.js";
import { FilesExpiryService } from "../../src/modules/foundation/files/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let minio: StartedTestContainer;
let client: S3Client;
const bucket = "test-exports";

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

/** 只授予学校应用内指定功能与动作，用于验证导出与敏感能力不互相推断。 */
async function limitedActor(
  schoolId: string,
  grants: { feature: string; actions: string[] }[],
) {
  const actor = await f.seed("school", null, schoolId);
  const roleId = v7();
  const mapping = JSON.stringify(
    Object.fromEntries(grants.map((grant) => [grant.feature, grant.actions])),
  );
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','school',$2,$1::uuid::text,'导出验收角色','all',id FROM public.roles WHERE code='school-admin'`,
    [roleId, schoolId],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions)
     SELECT $1, f.app_code, f.code,
       CASE WHEN f.app_code='school' AND $2::jsonb ? f.code THEN 'custom' ELSE 'none' END,
       CASE WHEN f.app_code='school' AND $2::jsonb ? f.code
         THEN ARRAY(SELECT jsonb_array_elements_text($2::jsonb -> f.code))
         ELSE NULL END
     FROM public.features f`,
    [roleId, mapping],
  );
  await f.pool.query(
    "INSERT INTO public.identity_roles(identity_id,role_id) VALUES($1,$2)",
    [actor.identityId, roleId],
  );
  return actor;
}

function query(term: { academicYearId: string; semesterId: string }) {
  return `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
}

async function downloadWorkbook(
  token: string,
  schoolId: string,
  fileId: string,
) {
  const response = await f.request(
    `/schools/${schoolId}/files/${fileId}/url`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  const { url } = successResponseSchema(fileDownloadSchema).parse(
    await response.json(),
  ).data;
  const buffer = Buffer.from(await (await fetch(url)).arrayBuffer());
  const sheets = await readXlsxFile(buffer);
  const sheet = sheets[0];
  if (!sheet) throw new Error("导出文件缺少工作表");
  return sheet.data as unknown[][];
}

/**
 * 请求线程只登记任务与导出请求；测试显式消费对应的 outbox 事件，
 * 等价于生产环境的 worker，然后读取任务终态与产物。
 */
async function runExport(token: string, taskId: string) {
  const { rows } = await f.pool.query(
    `SELECT e.id FROM public.outbox_events e
       JOIN public.export_requests r ON r.id::text = e.payload->>'recordId'
      WHERE r.task_id=$1 AND e.topic='export.create.requested'`,
    [taskId],
  );
  const eventId = rows[0]?.id as string | undefined;
  expect(eventId).toBeTruthy();
  await f.app
    .get(ExportsExecutionService)
    .execute({ datasource: "default", eventId: eventId as string });
  const detail = await f.request(`/tasks/${taskId}`, "GET", undefined, token);
  expect(detail.status).toBe(200);
  const task = successResponseSchema(taskSchema).parse(
    await detail.json(),
  ).data;
  expect(task.status).toBe("succeeded");
  expect(task.resultFileId).not.toBeNull();
  return {
    fileId: task.resultFileId as string,
    rowCount: task.summary.total ?? 0,
  };
}

it("导出行政班写审计并生成带水印的私有文件", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2031);
  const created = await f.request(
    `/schools/${school.orgId}/classes?${query(term)}`,
    "POST",
    {
      stage: 2,
      entryYear: 2031,
      classNo: 1,
      name: null,
      collegeId: null,
      majorId: null,
      status: 1,
    },
    school.token,
  );
  expect(created.status).toBe(201);

  const options = await f.request(
    `/schools/${school.orgId}/exports/options?feature=class`,
    "GET",
    undefined,
    school.token,
  );
  expect(options.status).toBe(200);
  expect(
    successResponseSchema(exportOptionsSchema).parse(await options.json()).data,
  ).toEqual({ canExport: true, canViewSensitive: false });

  const response = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    { feature: "class", query: { ...term, page: 1, pageSize: 20 } },
    school.token,
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(201);
  const result = successResponseSchema(exportResultSchema).parse(body).data;
  expect(result.task.type).toBe("export");
  expect(result.task.status).toBe("queued");
  // 请求线程只登记：产物尚未生成，必须先由 worker 消费事件。
  const pending = await f.pool.query(
    "SELECT status FROM public.export_requests WHERE task_id=$1",
    [result.task.id],
  );
  expect(pending.rows[0].status).toBe("queued");
  const finished = await runExport(school.token, result.task.id);
  expect(finished.rowCount).toBe(1);

  const aoa = await downloadWorkbook(
    school.token,
    school.orgId,
    finished.fileId,
  );
  expect(String(aoa[0]?.[0])).toContain("导出身份");
  expect(String(aoa[0]?.[0])).toContain(school.orgId.toLowerCase());
  expect(aoa[1]?.[0]).toBe("本文件敏感字段已脱敏");
  expect(aoa[3]).toEqual([
    "学段",
    "入学年份",
    "班号",
    "班级名称",
    "显示名称",
    "年级",
    "状态",
    "学生数",
    "教师",
  ]);

  const audits = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE action='export.create' AND school_id=$1",
    [school.orgId],
  );
  expect(audits.rows).toHaveLength(1);
  expect(audits.rows[0].changes.feature).toBe("class");
  expect(audits.rows[0].changes.rowCount).toBe(1);
});

it("学生导出默认脱敏，显式申请且有敏感权限时输出明文", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2026);
  const classResponse = await f.request(
    `/schools/${school.orgId}/classes?${query(term)}`,
    "POST",
    {
      stage: 2,
      entryYear: 2026,
      classNo: 2,
      name: null,
      collegeId: null,
      majorId: null,
      status: 1,
    },
    school.token,
  );
  const classId = successResponseSchema(classMutationResultSchema).parse(
    await classResponse.json(),
  ).data.id;
  const plainIdNo = "33010620120510123X";
  const student = await f.request(
    `/schools/${school.orgId}/students?${query(term)}`,
    "POST",
    {
      studentNo: "S2026001",
      name: "导出学生",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: plainIdNo,
      classId,
    },
    school.token,
  );
  expect(student.status).toBe(201);

  const masked = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    { feature: "student", query: { ...term, page: 1, pageSize: 20 } },
    school.token,
  );
  expect(masked.status).toBe(201);
  const maskedResult = successResponseSchema(exportResultSchema).parse(
    await masked.json(),
  ).data;
  const maskedFile = await runExport(school.token, maskedResult.task.id);
  const maskedRows = await downloadWorkbook(
    school.token,
    school.orgId,
    maskedFile.fileId,
  );
  expect(maskedRows[4]?.[5]).toBe("330***********123X");
  expect(maskedRows[1]?.[0]).toBe("本文件敏感字段已脱敏");

  const plain = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    {
      feature: "student",
      includeSensitive: true,
      query: { ...term, page: 1, pageSize: 20 },
    },
    school.token,
  );
  expect(plain.status).toBe(201);
  const plainResult = successResponseSchema(exportResultSchema).parse(
    await plain.json(),
  ).data;
  const plainFile = await runExport(school.token, plainResult.task.id);
  const plainRows = await downloadWorkbook(
    school.token,
    school.orgId,
    plainFile.fileId,
  );
  expect(plainRows[4]?.[5]).toBe(plainIdNo);
  expect(plainRows[1]?.[0]).toBe("本文件含明文敏感信息，仅限授权人员使用");
});

it("导出能力与敏感权限分别校验，缺少导出权限返回403", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2025);
  const viewer = await limitedActor(school.orgId, [
    { feature: "student", actions: ["view"] },
  ]);
  const options = await f.request(
    `/schools/${school.orgId}/exports/options?feature=student`,
    "GET",
    undefined,
    viewer.token,
  );
  // 没有任何导出动作时与导入能力接口一致，在路由层直接拒绝。
  expect(options.status).toBe(403);
  const denied = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    { feature: "student", query: { ...term, page: 1, pageSize: 20 } },
    viewer.token,
  );
  expect(denied.status).toBe(403);
  expect(apiResponseSchema.parse(await denied.json()).code).toBe(11101);

  const exporter = await limitedActor(school.orgId, [
    { feature: "student", actions: ["view", "export"] },
  ]);
  const exporterOptions = await f.request(
    `/schools/${school.orgId}/exports/options?feature=student`,
    "GET",
    undefined,
    exporter.token,
  );
  expect(exporterOptions.status).toBe(200);
  expect(
    successResponseSchema(exportOptionsSchema).parse(
      await exporterOptions.json(),
    ).data,
  ).toEqual({ canExport: true, canViewSensitive: false });
  const sensitiveDenied = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    {
      feature: "student",
      includeSensitive: true,
      query: { ...term, page: 1, pageSize: 20 },
    },
    exporter.token,
  );
  expect(sensitiveDenied.status).toBe(403);
  expect(apiResponseSchema.parse(await sensitiveDenied.json()).code).toBe(
    11101,
  );
});

it("成绩导出复用记录筛选口径并写审计，水印行在表头前", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2032);
  const { rows: tenantRows } = await f.pool.query(
    "SELECT schema_name FROM public.school_tenants WHERE school_id=$1",
    [school.orgId],
  );
  const schemaName = String(tenantRows[0]?.schema_name ?? "");
  expect(schemaName).not.toBe("");
  const q = (name: string) => `"${schemaName.replaceAll('"', '""')}"."${name}"`;
  const classId = v7();
  const studentId = v7();
  await f.pool.query(
    `INSERT INTO ${q("classes")}(id,stage,entry_year,class_no,status) VALUES($1,2,2030,1,1)`,
    [classId],
  );
  await f.pool.query(
    `INSERT INTO ${q("students")}(id,student_no,name,gender,birthday,id_type,id_card_enc,id_card_hash,class_id,status,student_index_id)
     VALUES($1,'S-SCORE-EXP','导出学生',1,'2014-01-02T00:00:00+08:00','居民身份证','enc-test-hash',repeat('b',64),$2,'studying',$3)`,
    [studentId, classId, v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_types(id,code,name) VALUES($1,'sport_item','运动项目') ON CONFLICT (code) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_items(id,type_code,value,label,description,sort,enabled,is_system)
     VALUES($1,'sport_item','rope-skipping','跳绳','',1,true,true) ON CONFLICT (type_code,value) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO ${q("score_standards")}(id,sport_item_code,gender,stage_label,segments)
     VALUES($1,'rope-skipping',0,'初中段','[{"minRaw":100,"maxRaw":null,"score":90},{"minRaw":60,"maxRaw":100,"score":70},{"minRaw":0,"maxRaw":60,"score":40}]'::jsonb)`,
    [v7()],
  );
  const record = await f.request(
    `/schools/${school.orgId}/scores/records`,
    "POST",
    {
      studentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      rawValue: 120,
      published: true,
    },
    school.token,
    v7(),
  );
  const recordBody = await record.json();
  expect(record.status, JSON.stringify(recordBody)).toBe(201);

  const options = await f.request(
    `/schools/${school.orgId}/exports/options?feature=score`,
    "GET",
    undefined,
    school.token,
  );
  expect(options.status).toBe(200);
  expect(
    successResponseSchema(exportOptionsSchema).parse(await options.json()).data,
  ).toEqual({ canExport: true, canViewSensitive: false });

  const response = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    {
      feature: "score",
      query: { ...term, page: 1, pageSize: 20, published: "true" },
    },
    school.token,
    v7(),
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(201);
  const result = successResponseSchema(exportResultSchema).parse(body).data;
  expect(result.task.status).toBe("queued");
  const finished = await runExport(school.token, result.task.id);
  expect(finished.rowCount).toBe(1);

  const aoa = await downloadWorkbook(
    school.token,
    school.orgId,
    finished.fileId,
  );
  expect(String(aoa[0]?.[0])).toContain("导出身份");
  expect(String(aoa[0]?.[0])).toContain(school.orgId.toLowerCase());
  expect(aoa[3]).toEqual([
    "学号",
    "姓名",
    "班级",
    "项目编码",
    "项目名称",
    "原始成绩",
    "单位",
    "得分",
    "等级",
    "发布状态",
    "录入时间",
  ]);
  expect(aoa[4]?.[0]).toBe("S-SCORE-EXP");
  expect(aoa[4]?.[1]).toBe("导出学生");
  expect(aoa[4]?.[3]).toBe("rope-skipping");
  expect(aoa[4]?.[4]).toBe("跳绳");
  expect(Number(aoa[4]?.[5])).toBe(120);
  expect(aoa[4]?.[9]).toBe("已发布");

  const audits = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE action='export.create' AND school_id=$1 AND changes->>'feature'='score'",
    [school.orgId],
  );
  expect(audits.rows).toHaveLength(1);
  expect(audits.rows[0].changes.rowCount).toBe(1);
});

it("到期清理删除对象与元数据，下载随即失效", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2024);
  const response = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    { feature: "class", query: { ...term, page: 1, pageSize: 20 } },
    school.token,
  );
  expect(response.status).toBe(201);
  const result = successResponseSchema(exportResultSchema).parse(
    await response.json(),
  ).data;
  const finished = await runExport(school.token, result.task.id);
  await f.pool.query(
    "UPDATE public.files SET created_at = now() - interval '3 hours', expires_at = now() - interval '1 hour' WHERE id=$1",
    [finished.fileId],
  );
  const service = f.app.get(FilesExpiryService) as unknown as {
    sweep(): Promise<void>;
  };
  await service.sweep();
  const rows = await f.pool.query("SELECT id FROM public.files WHERE id=$1", [
    finished.fileId,
  ]);
  expect(rows.rowCount).toBe(0);
  const download = await f.request(
    `/schools/${school.orgId}/files/${finished.fileId}/url`,
    "GET",
    undefined,
    school.token,
  );
  expect(download.status).toBe(404);
});

/** 公司侧只读/管理档位角色：grant 功能用 view 或 manage，其余功能明确为 none。 */
async function overviewActor(
  actor: { identityId: string; orgId: string },
  level: "view" | "manage",
  scope: "all" | "personal" = "all",
) {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id)
     SELECT $1,'custom','company',$2,$1::uuid::text,'平台导出验收角色',$3,id FROM public.roles WHERE code='company-super-admin'`,
    [id, actor.orgId, scope],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level)
     SELECT $1,app_code,code,CASE WHEN app_code='platform' AND code='grant' THEN $2 ELSE 'none' END FROM public.features`,
    [id, level],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    actor.identityId,
    id,
  ]);
  return actor;
}

async function createOverviewGrant(schoolId: string, agentId: string) {
  // 本测试文件只验证导出链路：直接写入授权行，避免为每所学校建独立库。
  await f.pool.query(
    `INSERT INTO public.agent_school_grants
       (id,school_id,agent_id,permissions,valid_from,valid_to,created_by,updated_by)
     VALUES ($1,$2,$3,$4,now(),now()+interval '60 days',$5,$5)`,
    [v7(), schoolId, agentId, ["school:class:view"], schoolId],
  );
}

async function downloadPlatformWorkbook(token: string, fileId: string) {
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
  const buffer = Buffer.from(await (await fetch(url)).arrayBuffer());
  const sheets = await readXlsxFile(buffer);
  const sheet = sheets[0];
  if (!sheet) throw new Error("平台导出文件缺少工作表");
  return sheet.data as unknown[][];
}

it("平台授权总览导出按筛选与范围生成文件并可经平台入口下载", async () => {
  const schoolA = await f.seed("school", "school-admin"),
    schoolB = await f.seed("school", "school-admin"),
    agent = await f.seed("agent", null);
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    schoolA.orgId,
    "导出甲学校",
  ]);
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    schoolB.orgId,
    "导出乙学校",
  ]);
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    agent.orgId,
    "导出代理商",
  ]);
  await createOverviewGrant(schoolA.orgId, agent.orgId);
  await createOverviewGrant(schoolB.orgId, agent.orgId);

  const reader = await f.seed("company", null);
  await overviewActor(reader, "view");
  const viewOnly = await f.request(
    "/platform/agent-grants/exports",
    "POST",
    {
      feature: "agent-grant-overview",
      query: { page: 1, pageSize: 20 },
    },
    reader.token,
  );
  expect(viewOnly.status).toBe(403);

  const manager = await f.seed("company", null);
  await overviewActor(manager, "manage", "personal");
  await f.pool.query(
    "INSERT INTO public.identity_scopes(identity_id,scope_type,scope_value) VALUES($1,'school',$2)",
    [manager.identityId, schoolA.orgId],
  );
  const response = await f.request(
    "/platform/agent-grants/exports",
    "POST",
    {
      feature: "agent-grant-overview",
      query: { page: 1, pageSize: 20, status: "active" },
    },
    manager.token,
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(201);
  const result = successResponseSchema(exportResultSchema).parse(body).data;
  expect(result.task.type).toBe("export");
  expect(result.task.schoolId).toBeNull();
  const pending = await f.pool.query(
    "SELECT school_id, feature FROM public.export_requests WHERE task_id=$1",
    [result.task.id],
  );
  expect(pending.rows[0].school_id).toBeNull();
  expect(pending.rows[0].feature).toBe("agent-grant-overview");

  const finished = await runExport(manager.token, result.task.id);
  expect(finished.rowCount).toBe(1);
  const aoa = await downloadPlatformWorkbook(manager.token, finished.fileId);
  expect(String(aoa[0]?.[0])).toContain("平台授权总览");
  expect(aoa[3]).toEqual([
    "学校",
    "代理商",
    "可以做的事",
    "生效时间",
    "有效期至",
    "状态",
    "收回原因",
  ]);
  expect(String(aoa[4]?.[0])).toBe("导出甲学校");
  expect(String(aoa[4]?.[0])).not.toBe("导出乙学校");

  const outsider = await f.seed("company", null);
  await overviewActor(outsider, "manage");
  const stolen = await f.request(
    `/platform/files/${finished.fileId}/url`,
    "GET",
    undefined,
    outsider.token,
  );
  expect(stolen.status).toBe(404);

  const keyword = await f.request(
    "/platform/agent-grants/exports",
    "POST",
    {
      feature: "agent-grant-overview",
      query: { page: 1, pageSize: 20, keyword: "导出乙" },
    },
    manager.token,
  );
  expect(keyword.status).toBe(201);
  const keywordResult = successResponseSchema(exportResultSchema).parse(
    await keyword.json(),
  ).data;
  const keywordFinished = await runExport(manager.token, keywordResult.task.id);
  expect(keywordFinished.rowCount).toBe(0);
});

it("单校导出接口拒绝平台功能码，平台入口拒绝单校功能码", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId);
  const term = await seedCalendar(f, 2023);
  const viaSchool = await f.request(
    `/schools/${school.orgId}/exports`,
    "POST",
    {
      feature: "agent-grant-overview",
      query: { page: 1, pageSize: 20 },
    },
    school.token,
  );
  expect(viaSchool.status).toBe(403);

  const company = await f.seed("company", null);
  await overviewActor(company, "manage");
  const viaPlatform = await f.request(
    "/platform/agent-grants/exports",
    "POST",
    { feature: "class", query: { ...term, page: 1, pageSize: 20 } },
    company.token,
  );
  expect(viaPlatform.status).toBe(400);
});

it("学院与专业导出生成带水印文件且仅含各自字段", async () => {
  const school = await f.seed("school", "school-admin");
  await provisionSchool(f, school.orgId, [4]);
  const collegeResponse = await f.request(
    `/schools/${school.orgId}/colleges`,
    "POST",
    { name: "体育学院", sort: 1 },
    school.token,
  );
  expect(collegeResponse.status).toBe(201);
  const college = successResponseSchema(collegeMutationResultSchema).parse(
    await collegeResponse.json(),
  ).data;
  const majorResponse = await f.request(
    `/schools/${school.orgId}/majors`,
    "POST",
    { name: "体育教育", collegeId: college.id },
    school.token,
  );
  expect(majorResponse.status).toBe(201);

  for (const feature of ["college", "major"] as const) {
    const options = await f.request(
      `/schools/${school.orgId}/exports/options?feature=${feature}`,
      "GET",
      undefined,
      school.token,
    );
    expect(options.status).toBe(200);
    expect(
      successResponseSchema(exportOptionsSchema).parse(await options.json())
        .data,
    ).toEqual({ canExport: true, canViewSensitive: false });

    const response = await f.request(
      `/schools/${school.orgId}/exports`,
      "POST",
      { feature, query: { page: 1, pageSize: 20 } },
      school.token,
    );
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(201);
    const result = successResponseSchema(exportResultSchema).parse(body).data;
    const finished = await runExport(school.token, result.task.id);
    expect(finished.rowCount).toBe(1);

    const aoa = await downloadWorkbook(
      school.token,
      school.orgId,
      finished.fileId,
    );
    if (feature === "college") {
      expect(aoa[3]).toEqual(["学院名称", "排序", "状态"]);
      expect(aoa[4]?.[0]).toBe("体育学院");
    } else {
      expect(aoa[3]).toEqual(["专业名称", "所属学院"]);
      expect(aoa[4]).toEqual(["体育教育", "体育学院"]);
    }
  }
});
