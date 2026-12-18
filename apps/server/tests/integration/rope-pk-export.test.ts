import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import type { WorkerConfig } from "@smart-sport/config/env";
import {
  apiResponseSchema,
  exportResultSchema,
  fileDownloadSchema,
  ropePkRoomSchema,
  ropeSessionMutationResultSchema,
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
import { FoundationJobsWorker } from "../../../worker/dist/foundation-jobs-worker.js";
import { OutboxPublisherWorker } from "../../../worker/dist/outbox-publisher-worker.js";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { TenantMigrator, TenantService } from "../../src/infra/tenant/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let minio: StartedTestContainer;
let storage: S3Client;
let year = 2080;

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
  storage = new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: access, secretAccessKey: secret },
  });
  await storage.send(new CreateBucketCommand({ Bucket: "test-pk-exports" }));
  f = await roleManagementFixture(false, {
    S3_ENDPOINT: endpoint,
    S3_REGION: "us-east-1",
    S3_BUCKET: "test-pk-exports",
    S3_ACCESS_KEY_ID: access,
    S3_SECRET_ACCESS_KEY: secret,
  });
}, 120000);

afterAll(async () => {
  await f?.stop();
  storage?.destroy();
  await minio?.stop();
}, 30000);

async function school(label: string, jumps: number[]) {
  const actor = await f.seed("school", "school-admin");
  await f.pool.query("UPDATE public.orgs SET name=$2 WHERE id=$1", [
    actor.orgId,
    label,
  ]);
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,ARRAY[2],'{\"2\":3}','公办')",
    [actor.orgId, String(7200000000 + year)],
  );
  await f.app.get(TenantMigrator).provisionSchool(actor.orgId);
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract'
     FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL`,
    [v7(), actor.orgId],
  );
  const academicYearId = v7(),
    semesterId = v7();
  const startYear = year++;
  await f.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date) VALUES($1,$2,$3,$4)",
    [
      academicYearId,
      `${startYear}学年`,
      `${startYear}-09-01`,
      `${startYear + 1}-08-31`,
    ],
  );
  await f.pool.query(
    "INSERT INTO public.semesters(id,academic_year_id,term,name,start_date,end_date) VALUES($1,$2,1,'第一学期',$3,$4)",
    [
      semesterId,
      academicYearId,
      `${startYear}-09-01`,
      `${startYear + 1}-01-31`,
    ],
  );
  const tenant = await f.app.get(TenantService).forSchool(actor.orgId);
  const classId = v7();
  await tenant.db.insert(tenant.t.classes).values({
    id: classId,
    stage: 2,
    entryYear: startYear,
    classNo: 1,
    name: `${label}参赛班`,
  });
  const created = await f.request(
    `/schools/${actor.orgId}/rope/sessions`,
    "POST",
    {
      academicYearId,
      semesterId,
      title: "战报验收场次",
      mode: "countdown_60",
      classIds: [classId],
    },
    actor.token,
  );
  expect(created.status).toBe(201);
  const session = successResponseSchema(ropeSessionMutationResultSchema).parse(
    await created.json(),
  ).data;
  const credentials = f.app.get(MemberCredentials);
  const students = jumps.map((_, i) => ({
    id: v7(),
    studentNo: `PRIVATE-${i}`,
    name: `隐私学生${i}`,
    gender: 1,
    birthday: new Date("2012-05-10"),
    idType: "resident_id",
    idCardEnc: credentials.encryptIdCard("33010620120510123X"),
    idCardHash: credentials.idCardHash(
      "resident_id",
      `33010620120510${String(i).padStart(4, "0")}`,
    ),
    classId,
    studentIndexId: v7(),
  }));
  if (students.length) {
    await tenant.db.insert(tenant.t.students).values(students);
    await tenant.db.insert(tenant.t.ropeSessionRecords).values(
      students.map((s, i) => ({
        id: v7(),
        sessionId: session.id,
        studentId: s.id,
        jumps: jumps[i],
        durationSec: 60,
      })),
    );
  }
  return { actor, session, students };
}

async function finishedRoom(scoringMode: "total_jumps" | "avg_jumps") {
  const a = await school("红方学校", [60, 60]);
  const b = await school("蓝方学校", [100]);
  const created = await f.request(
    "/rope/pk-rooms",
    "POST",
    {
      schoolId: a.actor.orgId,
      sessionId: a.session.id,
      scoringMode,
    },
    a.actor.token,
  );
  expect(created.status).toBe(201);
  const room = successResponseSchema(ropePkRoomSchema).parse(
    await created.json(),
  ).data;
  const joined = await f.request(
    "/rope/pk-rooms/join",
    "POST",
    {
      schoolId: b.actor.orgId,
      sessionId: b.session.id,
      inviteCode: room.inviteCode,
    },
    b.actor.token,
  );
  expect(joined.status).toBe(201);
  const stopped = await f.request(
    `/rope/pk-rooms/${room.id}/control`,
    "POST",
    {
      schoolId: a.actor.orgId,
      command: "STOP",
    },
    a.actor.token,
  );
  expect(stopped.status).toBe(200);
  const published = await f.request(
    `/rope/pk-rooms/${room.id}/publish`,
    "POST",
    {
      schoolId: a.actor.orgId,
    },
    a.actor.token,
  );
  expect(published.status).toBe(200);
  return { a, b, room };
}

async function register(
  actor: Awaited<ReturnType<typeof f.seed>>,
  roomId: string,
  key = v7(),
) {
  return f.request(
    `/schools/${actor.orgId}/exports`,
    "POST",
    {
      feature: "rope-pk-report",
      query: { roomId },
    },
    actor.token,
    key,
  );
}

async function consume(taskId: string, token: string) {
  const config = {
    ...f.config,
    WORKER_QUEUE_PREFIX: `pk-export-${v7()}`,
  } as unknown as WorkerConfig;
  const database = {
    DATABASE_URL: f.pool.options.connectionString ?? "",
    EXTRA_DATASOURCES: {},
  };
  const worker = new FoundationJobsWorker(config, database);
  const publisher = new OutboxPublisherWorker(config, database);
  try {
    await worker.start();
    await publisher.start();
    const deadline = Date.now() + 15000;
    for (;;) {
      const response = await f.request(
        `/tasks/${taskId}`,
        "GET",
        undefined,
        token,
      );
      expect(response.status).toBe(200);
      const task = successResponseSchema(taskSchema).parse(
        await response.json(),
      ).data;
      if (task.status === "succeeded" || task.status === "failed") return task;
      if (Date.now() > deadline) throw new Error("等待战报导出任务超时");
      await delay(50);
    }
  } finally {
    await publisher.beforeApplicationShutdown();
    await worker.beforeApplicationShutdown();
  }
}

it.each(["total_jumps", "avg_jumps"] as const)(
  "%s 战报经真实队列生成私有文件，只含聚合结果且隔离下载",
  async (mode) => {
    const { a, b, room } = await finishedRoom(mode);
    const key = v7();
    const response = await register(a.actor, room.id, key);
    expect(response.status).toBe(201);
    const { task } = successResponseSchema(exportResultSchema).parse(
      await response.json(),
    ).data;
    expect(task.status).toBe("queued");
    const replay = await register(a.actor, room.id, key);
    expect(replay.status).toBe(409);
    const repeated = apiResponseSchema.parse(await replay.json());
    expect(repeated.code).toBe(90003);
    expect(exportResultSchema.parse(repeated.data).task.id).toBe(task.id);
    const done = await consume(task.id, a.actor.token);
    expect(done.status).toBe("succeeded");
    expect(done.summary.total).toBe(2);
    expect(done.resultFileId).not.toBeNull();
    const urlResponse = await f.request(
      `/schools/${a.actor.orgId}/files/${done.resultFileId}/url`,
      "GET",
      undefined,
      a.actor.token,
    );
    expect(urlResponse.status).toBe(200);
    const { url } = successResponseSchema(fileDownloadSchema).parse(
      await urlResponse.json(),
    ).data;
    const download = await fetch(url);
    expect(download.status).toBe(200);
    const sheets = await readXlsxFile(
      Buffer.from(await download.arrayBuffer()),
    );
    const rows = sheets[0]?.data;
    expect(rows?.[3]).toEqual([
      "名次",
      "学校",
      "班级",
      "红/蓝方",
      "参测人数",
      "总次数",
      "人均次数",
      "是否胜方",
      "房间状态",
    ]);
    const results = rows?.slice(4);
    const red = [
      mode === "total_jumps" ? 1 : 2,
      "红方学校",
      "红方学校参赛班",
      "红方",
      2,
      120,
      60,
      mode === "total_jumps" ? "是" : "否",
      "finished",
    ];
    const blue = [
      mode === "total_jumps" ? 2 : 1,
      "蓝方学校",
      "蓝方学校参赛班",
      "蓝方",
      1,
      100,
      100,
      mode === "total_jumps" ? "否" : "是",
      "finished",
    ];
    expect(results).toEqual(mode === "total_jumps" ? [red, blue] : [blue, red]);
    const text = JSON.stringify(rows);
    for (const marker of [
      "隐私学生",
      "PRIVATE-",
      "33010620120510123X",
      ...a.students.map((s) => s.id),
      ...b.students.map((s) => s.id),
    ])
      expect(text).not.toContain(marker);
    for (const actor of [b.actor, await f.seed("school", "school-admin")]) {
      const denied = await f.request(
        `/schools/${a.actor.orgId}/files/${done.resultFileId}/url`,
        "GET",
        undefined,
        actor.token,
      );
      expect(denied.status).toBe(404);
      expect(apiResponseSchema.parse(await denied.json()).code).toBe(90004);
    }
    const audits = await f.pool.query(
      "SELECT changes FROM public.audit_logs WHERE action='export.create' AND target_id=$1",
      [task.id],
    );
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0].changes.rowCount).toBe(2);
    expect(audits.rows[0].changes.feature).toBe("rope-pk-report");
  },
  30000,
);

it("无发布权限拒绝导出，非参赛学校不能登记他校战报", async () => {
  const { a, room } = await finishedRoom("total_jumps");
  const viewer = await f.seed("school", null, a.actor.orgId);
  const denied = await register(viewer, room.id);
  expect(denied.status).toBe(403);
  const outsider = await school("未参赛学校", []);
  const hidden = await register(outsider.actor, room.id);
  expect(hidden.status).toBe(404);
  expect(apiResponseSchema.parse(await hidden.json()).code).toBe(90004);
});

it("排队后撤销发布权限，worker 不生成战报文件", async () => {
  const { a, room } = await finishedRoom("total_jumps");
  const response = await register(a.actor, room.id);
  expect(response.status).toBe(201);
  const { task } = successResponseSchema(exportResultSchema).parse(
    await response.json(),
  ).data;
  await f.pool.query("DELETE FROM public.identity_roles WHERE identity_id=$1", [
    a.actor.identityId,
  ]);
  const done = await consume(task.id, a.actor.token);
  expect(done.status).toBe("failed");
  expect(done.resultFileId).toBeNull();
  const files = await f.pool.query(
    "SELECT file_id FROM public.export_requests WHERE task_id=$1",
    [task.id],
  );
  expect(files.rows[0].file_id).toBeNull();
}, 30000);

async function restrictPublisher(actor: Awaited<ReturnType<typeof f.seed>>) {
  const roleId = v7();
  await f.pool.query(
    `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id)
     SELECT $1,'custom','school',$2,$1::uuid::text,'战报负责范围验收','personal',id
     FROM public.roles WHERE code='school-admin'`,
    [roleId, actor.orgId],
  );
  await f.pool.query(
    `INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions)
     SELECT $1,app_code,code,CASE WHEN app_code='rope' AND code='competition' THEN 'custom' ELSE 'none' END,
     CASE WHEN app_code='rope' AND code='competition' THEN ARRAY['publish'] ELSE NULL END
     FROM public.features`,
    [roleId],
  );
  await f.pool.query("DELETE FROM public.identity_roles WHERE identity_id=$1", [
    actor.identityId,
  ]);
  await f.pool.query(
    "INSERT INTO public.identity_roles(identity_id,role_id) VALUES($1,$2)",
    [actor.identityId, roleId],
  );
}

it("发布动作按负责年级校验，排队后收窄范围也不能导出", async () => {
  const { a, room } = await finishedRoom("total_jumps");
  await restrictPublisher(a.actor);
  const hidden = await register(a.actor, room.id);
  expect(hidden.status).toBe(404);
  await f.pool.query(
    "INSERT INTO public.identity_scopes(identity_id,scope_type,scope_value) VALUES($1,'grade','21')",
    [a.actor.identityId],
  );
  const allowed = await register(a.actor, room.id);
  expect(allowed.status).toBe(201);
  const { task } = successResponseSchema(exportResultSchema).parse(
    await allowed.json(),
  ).data;
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [a.actor.identityId],
  );
  const denied = await consume(task.id, a.actor.token);
  expect(denied.status).toBe("failed");
  expect(denied.resultFileId).toBeNull();
}, 30000);

it("排队后关闭跳绳应用，worker 不生成战报文件", async () => {
  const { a, room } = await finishedRoom("avg_jumps");
  const response = await register(a.actor, room.id);
  expect(response.status).toBe(201);
  const { task } = successResponseSchema(exportResultSchema).parse(
    await response.json(),
  ).data;
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now(),version=version+1 WHERE school_id=$1 AND app_code='rope'",
    [a.actor.orgId],
  );
  const denied = await consume(task.id, a.actor.token);
  expect(denied.status).toBe("failed");
  expect(denied.resultFileId).toBeNull();
}, 30000);
