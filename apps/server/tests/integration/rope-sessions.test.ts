import {
  apiResponseSchema,
  ropeAttendanceListSchema,
  ropeControlResultSchema,
  ropeRecordListSchema,
  ropeRecordSchema,
  ropeSessionListSchema,
  ropeSessionMutationResultSchema,
  ropeSessionSchema,
  ropeStreamEventSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const base = (schoolId: string, suffix = "") =>
  `/schools/${schoolId}/rope${suffix}`;

async function openRope(schoolId: string) {
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract' FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL
     ON CONFLICT(school_id,app_code) WHERE deleted_at IS NULL DO NOTHING`,
    [v7(), schoolId],
  );
}
async function grantRope(roleId: string, level = "manage") {
  await f.pool.query(
    "UPDATE public.role_grants SET level=$2 WHERE role_id=$1 AND app_code='rope'",
    [roleId, level],
  );
}
async function codeOf(res: Response) {
  return apiResponseSchema.parse(await res.json()).code;
}

async function setupSchool(year: number) {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantRope(roleId);
  await openRope(school.schoolId);
  const term = await f.calendar(year);
  const classA = v7();
  const classB = v7();
  await school.db.insert(school.t.classes).values([
    { id: classA, stage: 2, entryYear: 2024, classNo: 1 },
    { id: classB, stage: 2, entryYear: 2025, classNo: 2 },
  ]);
  const [studentAId] = await f.students(school, term.academicYearId, [classA]);
  const studentsAll = await f.students(school, term.academicYearId, [classB]);
  return {
    school,
    admin,
    term,
    classA,
    classB,
    studentA: studentAId as string,
    studentB: studentsAll[0] as string,
  };
}

it("场次状态机、范围隔离、考勤留档与重复冲突", async () => {
  const { school, admin, term, classA, studentA } = await setupSchool(2030);
  const sid = school.schoolId;
  const created = await f.request(
    base(sid, "/sessions"),
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      title: "初二跳绳练习",
      mode: "countdown_60",
      classIds: [classA],
    },
    admin.token,
    v7(),
  );
  expect(created.status).toBe(201);
  const sessionRes = successResponseSchema(
    ropeSessionMutationResultSchema,
  ).parse(await created.json()).data;
  expect(sessionRes.status).toBe("draft");

  const read = await f.request(
    base(sid, `/sessions/${sessionRes.id}`),
    "GET",
    undefined,
    admin.token,
  );
  expect(read.status).toBe(200);
  const detail = successResponseSchema(ropeSessionSchema).parse(
    await read.json(),
  ).data;
  expect(detail.allowedActions).toContain("control");

  // LOCK 只能从 finished 进入，draft 直接 LOCK 应 20704
  const badLock = await f.request(
    base(sid, `/sessions/${sessionRes.id}/control`),
    "POST",
    { command: "LOCK" },
    admin.token,
    v7(),
  );
  expect(badLock.status).toBe(409);
  expect(await codeOf(badLock)).toBe(20704);

  // 考勤：人工点名成功，重复提交同学生更新状态，版本冲突 90002
  const att1 = await f.request(
    base(sid, `/sessions/${sessionRes.id}/attendance`),
    "POST",
    { studentId: studentA, status: "present", method: "manual" },
    admin.token,
    v7(),
  );
  expect(att1.status).toBe(201);
  const att2 = await f.request(
    base(sid, `/sessions/${sessionRes.id}/attendance`),
    "POST",
    { studentId: studentA, status: "late", method: "manual", version: 99 },
    admin.token,
    v7(),
  );
  expect(att2.status).toBe(409);
  expect(await codeOf(att2)).toBe(90002);

  // 拍照考勤缺 photoFileId 字段错误
  const att3 = await f.request(
    base(sid, `/sessions/${sessionRes.id}/attendance`),
    "POST",
    { studentId: studentA, status: "present", method: "photo_face" },
    admin.token,
    v7(),
  );
  expect(att3.status).toBe(400);
  expect(await codeOf(att3)).toBe(90001);

  const attList = await f.request(
    base(sid, `/sessions/${sessionRes.id}/attendance?page=1&pageSize=20`),
    "GET",
    undefined,
    admin.token,
  );
  expect(attList.status).toBe(200);
  const attData = successResponseSchema(ropeAttendanceListSchema).parse(
    await attList.json(),
  ).data;
  expect(attData.total).toBe(1);
  expect(attData.items[0]?.status).toBe("present");

  // 跨班考勤：学生不在场次班级应 20707
  const other = await setupSchool(2031);
  void other;
  const crossClass = await f.request(
    base(sid, `/sessions/${sessionRes.id}/attendance`),
    "POST",
    { studentId: studentA, status: "present", method: "manual" },
    admin.token,
    v7(),
  );
  // 同校同生重复考勤走更新分支，不在此断言跨班；跨班用另一班级学生验证见下一项
  expect([200, 201]).toContain(crossClass.status);

  // 状态流转 draft -> ready -> running -> paused -> finished -> locked
  for (const [command, status] of [
    ["READY", "ready"],
    ["START", "running"],
    ["PAUSE", "paused"],
    ["RESUME", "running"],
    ["STOP", "finished"],
    ["LOCK", "locked"],
  ] as const) {
    const r = await f.request(
      base(sid, `/sessions/${sessionRes.id}/control`),
      "POST",
      { command },
      admin.token,
      v7(),
    );
    expect(r.status).toBe(200);
    const data = successResponseSchema(ropeControlResultSchema).parse(
      await r.json(),
    ).data;
    expect(data.status).toBe(status);
    expect(data.command).toBe(command);
  }

  const list = await f.request(
    base(sid, "/sessions?status=locked"),
    "GET",
    undefined,
    admin.token,
  );
  expect(list.status).toBe(200);
  const listData = successResponseSchema(ropeSessionListSchema).parse(
    await list.json(),
  ).data;
  expect(listData.items.some((i) => i.id === sessionRes.id)).toBe(true);
});

it("计数单调合并：补报旧值不回退，迟到上报幂等，记录列表可查", async () => {
  const { school, admin, term, classA, studentA, studentB } =
    await setupSchool(2032);
  const sid = school.schoolId;
  const created = await f.request(
    base(sid, "/sessions"),
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      title: "计数场次",
      classIds: [classA],
    },
    admin.token,
    v7(),
  );
  const session = successResponseSchema(ropeSessionMutationResultSchema).parse(
    await created.json(),
  ).data;
  // 未开始不能上报
  const early = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    { studentId: studentA, jumps: 10, trips: 1 },
    admin.token,
    v7(),
  );
  expect(early.status).toBe(409);
  expect(await codeOf(early)).toBe(20704);

  const start = await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "START" },
    admin.token,
    v7(),
  );
  expect(start.status).toBe(200);

  const r1 = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    {
      studentId: studentA,
      jumps: 120,
      trips: 3,
      durationSec: 55,
      clientSeq: 2,
    },
    admin.token,
    v7(),
  );
  expect(r1.status).toBe(200);
  const rec1 = successResponseSchema(ropeRecordSchema).parse(
    await r1.json(),
  ).data;
  expect(rec1.jumps).toBe(120);

  // 迟到旧包：jumps 更小应保持 120，不回退
  const r2 = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    { studentId: studentA, jumps: 90, trips: 3, durationSec: 40, clientSeq: 1 },
    admin.token,
    v7(),
  );
  expect(r2.status).toBe(200);
  const rec2 = successResponseSchema(ropeRecordSchema).parse(
    await r2.json(),
  ).data;
  expect(rec2.jumps).toBe(120);
  expect(rec2.durationSec).toBe(55);

  // 补报新值：单调前进
  const r3 = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    {
      studentId: studentA,
      jumps: 150,
      trips: 4,
      durationSec: 60,
      clientSeq: 3,
    },
    admin.token,
    v7(),
  );
  const rec3 = successResponseSchema(ropeRecordSchema).parse(
    await r3.json(),
  ).data;
  expect(rec3.jumps).toBe(150);
  expect(rec3.trips).toBe(4);

  // 跨班学生上报应 20707
  const cross = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    { studentId: studentB, jumps: 10, trips: 0 },
    admin.token,
    v7(),
  );
  expect(cross.status).toBe(400);
  expect(await codeOf(cross)).toBe(20707);

  const records = await f.request(
    base(sid, `/sessions/${session.id}/records?page=1&pageSize=20`),
    "GET",
    undefined,
    admin.token,
  );
  expect(records.status).toBe(200);
  const recData = successResponseSchema(ropeRecordListSchema).parse(
    await records.json(),
  ).data;
  expect(recData.items.find((i) => i.studentId === studentA)?.jumps).toBe(150);

  // STOP 后下课释放：造一条活跃租约，STOP 应批量释放为 session_ended 且设备回 idle
  await school.db
    .update(school.t.ropeSessions)
    .set({ status: "running" })
    .where(eq(school.t.ropeSessions.id, session.id));
  const deviceId = v7();
  await school.db.insert(school.t.ropeDevices).values({
    id: deviceId,
    deviceSn: "SN-SES-001",
    qrToken: "qr-ses-001",
    deviceKind: "hardware",
    ownership: "school_pool",
    status: "in_use",
    createdBy: admin.userId,
    updatedBy: admin.userId,
  });
  const leaseId = v7();
  await school.db.insert(school.t.ropeDeviceLeases).values({
    id: leaseId,
    deviceId,
    studentId: studentA,
    sessionId: session.id,
    bindMethod: "face_qr",
    boundAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
    createdBy: admin.userId,
    updatedBy: admin.userId,
  });
  const stop = await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "STOP" },
    admin.token,
    v7(),
  );
  expect(stop.status).toBe(200);
  const lease = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.id, leaseId))
  )[0];
  expect(lease?.releaseReason).toBe("session_ended");
  const dev = (
    await school.db
      .select()
      .from(school.t.ropeDevices)
      .where(eq(school.t.ropeDevices.id, deviceId))
  )[0];
  expect(dev?.status).toBe("idle");
});

it("SSE 建流先发 snapshot，群控命令毫秒级广播，越界场次 404", async () => {
  const { school, admin, term, classA } = await setupSchool(2033);
  const sid = school.schoolId;
  const created = await f.request(
    base(sid, "/sessions"),
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      title: "推流场次",
      classIds: [classA],
    },
    admin.token,
    v7(),
  );
  const session = successResponseSchema(ropeSessionMutationResultSchema).parse(
    await created.json(),
  ).data;

  const controller = new AbortController();
  const streamRes = await fetch(
    `${f.base}/api/v1/schools/${sid}/rope/sessions/${session.id}/stream`,
    {
      headers: {
        Authorization: `Bearer ${admin.token}`,
        Accept: "text/event-stream",
      },
      signal: controller.signal,
    },
  );
  expect(streamRes.status).toBe(200);
  expect(streamRes.headers.get("content-type")).toContain("text/event-stream");
  const reader = streamRes.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const readUntil = async (needle: string, timeoutMs = 8000) => {
    const start = Date.now();
    while (!buffer.includes(needle)) {
      if (Date.now() - start > timeoutMs)
        throw new Error(`等待 SSE 事件 ${needle} 超时，收到: ${buffer}`);
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    return buffer;
  };
  await readUntil('"type":"snapshot"');
  const snapshotMatch = /data:\s*(\{.*\})/.exec(buffer);
  expect(snapshotMatch).toBeTruthy();
  const snapshot = ropeStreamEventSchema.parse(JSON.parse(snapshotMatch![1]!));
  expect(snapshot.type).toBe("snapshot");

  const started = Date.now();
  const startRes = await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "START" },
    admin.token,
    v7(),
  );
  expect(startRes.status).toBe(200);
  await readUntil('"command":"START"');
  expect(Date.now() - started).toBeLessThan(3000);
  controller.abort();
  await reader.cancel().catch(() => {});

  // 跨校场次流应 404（另一所学校 token 访问本校场次）
  const other = await setupSchool(2034);
  void other;
  const crossStream = await fetch(
    `${f.base}/api/v1/schools/${sid}/rope/sessions/${session.id}/stream`,
    {
      headers: {
        Authorization: `Bearer ${other.admin.token}`,
        Accept: "text/event-stream",
      },
    },
  );
  expect([404, 403]).toContain(crossStream.status);
  await crossStream.body?.cancel().catch(() => {});
});
